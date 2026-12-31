import { prepareSkinRental, revokeSkin } from '../../../shared/ascension/skin-rental';
import { SKIN_ITEM } from '../../../shared/ascension/skins';
import { Guild, GuildMember } from 'discord.js';
import UserModel from '../../user/models/user.model';
import { UserService } from '../../user/services/user.service';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway, type ExpeditionTier } from '../../../shared/peak-hunters';
import { ShopRentalRepository } from '../repositories/shop-rental.repository';
import { PackBudgetRepository } from '../repositories/pack-budget.repository';
import { ShopPurchaseRepository } from '../repositories/shop-purchase.repository';
import { RedenominationMarkerRepository } from '../repositories/redenomination-marker.repository';
import { parisWeekKey } from '../../../shared/time/week-key';
import { ColorRoleService } from './color-role.service';
import {
  PACK_WEEKLY_BUDGET,
  cardThemeAfterPurchase,
  findItem,
  packTierOf,
  type ShopItem,
  type ShopVariant,
  type ShopWallet,
} from '../catalog';
import { executeShopPurchase, shopReceipt, type ShopPurchaseFailure, type ShopPurchaseResult } from './shop-purchase';
import { tcgGateway } from '../../../shared/tcg';

const LOG_FEATURE = '🛒 Boutique';

let redenominated = false;

/**
 * Les prix sont à la nouvelle échelle (economy.md §8). Entre le déploiement et
 * `scripts/redenominate.mjs --apply`, les soldes valent encore dix fois trop :
 * la boutique reste fermée tant que le marqueur de migration n'est pas posé.
 */
async function isRedenominated(): Promise<boolean> {
  if (redenominated) return true;
  redenominated = await RedenominationMarkerRepository.isPosed();
  return redenominated;
}

export type PurchaseFailure = 'closed' | 'soon' | 'variant' | 'limit' | 'funds' | 'grant' | 'owned';
export type PurchaseResult =
  | { ok: true; expiresAt?: Date; wallet: ShopWallet }
  | { ok: false; reason: PurchaseFailure };

export interface PurchaseByUserIdInput {
  userId: string;
  itemId: string;
  variantId?: string;
  quantity?: number;
  requestId?: string;
  resolveMember?: () => Promise<GuildMember | null>;
}

async function grantForUser(
  userId: string,
  item: ShopItem,
  variant: ShopVariant | undefined,
  qty: number,
  member: GuildMember | null,
): Promise<void> {
  const packTier = packTierOf(item);
  if (packTier) return peakHuntersGateway.grantPacks(userId, packTier as ExpeditionTier, qty);

  switch (item.id) {
    case SKIN_ITEM.id:
      return prepareSkinRental(userId, variant!.id);
    case 'role-color':
      if (!member) throw new Error(`Membre Discord introuvable pour appliquer le rôle coloré de ${userId}`);
      await ColorRoleService.apply(member, variant!);
      return;
    case 'profile-theme': {
      const user = await UserModel.findOne({ discordId: userId }, { 'profil.cardTheme': 1, 'profil.ownedCardThemes': 1 }).lean();
      const equipped = user?.profil?.cardTheme ?? null;
      if (cardThemeAfterPurchase(equipped, variant!.id, user?.profil?.ownedCardThemes) !== equipped) {
        await UserModel.updateOne({ discordId: userId, 'profil.cardTheme': equipped }, { $unset: { 'profil.cardTheme': '' } });
      }
      return;
    }
    default:
      throw new Error(`Aucune livraison définie pour l'article ${item.id}`);
  }
}

async function revokeItem(guild: Guild, userId: string, itemId: string, variantId: string | undefined): Promise<void> {
  switch (itemId) {
    case SKIN_ITEM.id:
      if (variantId) await revokeSkin(userId, variantId);
      return;
    case 'role-color': {
      const member = await guild.members.fetch(userId).catch(() => null);
      await ColorRoleService.revoke(guild, userId, member);
      return;
    }
    case 'profile-theme':
      if (variantId) await UserModel.updateOne({ discordId: userId, 'profil.cardTheme': variantId }, { $unset: { 'profil.cardTheme': '' } });
      return;
    default:
      console.warn(`[Shop] Expiration ignorée : aucune révocation pour ${itemId}`);
  }
}

function toLegacyFailure(reason: ShopPurchaseFailure): PurchaseFailure {
  if (reason === 'item' || reason === 'busy') return 'grant';
  return reason;
}

export class ShopService {
  static async isOpen(): Promise<boolean> {
    return isRedenominated();
  }

  static async purchaseByUserId(input: PurchaseByUserIdInput): Promise<ShopPurchaseResult> {
    const item = findItem(input.itemId);
    if (!item) return { ok: false, reason: 'item' };

    let resolvedMember: GuildMember | null | undefined;
    const loadMember = async (): Promise<GuildMember | null> => {
      if (resolvedMember !== undefined) return resolvedMember;
      resolvedMember = input.resolveMember ? await input.resolveMember().catch(() => null) : null;
      return resolvedMember;
    };

    return executeShopPurchase(
      {
        isOpen: isRedenominated,
        store: ShopPurchaseRepository,
        reservePackBudget: (userId, weekKey, amount, cap) => PackBudgetRepository.reserve(userId, weekKey, amount, cap),
        releasePackBudget: (userId, weekKey, amount) => PackBudgetRepository.release(userId, weekKey, amount),
        tryDebit: (userId, amount) => UserService.tryDebit(userId, amount),
        buyCardThemeForever: (userId, themeId, amount, receipt) => UserService.buyCardThemeForever(userId, themeId, amount, receipt),
        refund: async (userId, amount) => {
          await UserModel.updateOne({ discordId: userId }, { $inc: { 'profil.money': amount } });
        },
        canGrant: async (_userId, targetItem) => {
          if (packTierOf(targetItem)) return !(await tcgGateway.peakHuntersRetired());
          if (targetItem.id !== 'role-color') return true;
          return (await loadMember()) !== null;
        },
        grant: async (userId, targetItem, variant, qty) => {
          const member = targetItem.id === 'role-color' ? await loadMember() : null;
          await grantForUser(userId, targetItem, variant, qty, member);
        },
        extendRental: (userId, itemId, variantId, days) => ShopRentalRepository.extend(userId, itemId, variantId, days),
        logBurn: (userId, amount, reason, requestId) =>
          requestId
            ? LogService.economyOnce(userId, amount, reason, LOG_FEATURE, 'burn', shopReceipt(requestId))
            : LogService.economy(userId, amount, reason, LOG_FEATURE, 'burn'),
        findCommitted: async (userId, requestId, targetItem) => {
          if (targetItem.cardTheme) return (await UserService.hasDebitReceipt(userId, shopReceipt(requestId))) ? { expiresAt: null } : null;
          const committed = await LogService.hasEconomyRef(userId, `shop:${requestId}`, 'burn');
          if (!committed) return null;
          if (!targetItem.durationDays) return { expiresAt: null };
          const active = await ShopRentalRepository.activeOf(userId);
          const rental = active.find(entry => entry.itemId === targetItem.id);
          return { expiresAt: rental ? new Date(rental.expiresAt) : null };
        },
        getWallet: userId => this.getWallet(userId),
        weekKey: parisWeekKey,
      },
      {
        userId: input.userId,
        item,
        variantId: input.variantId,
        quantity: input.quantity,
        requestId: input.requestId,
      },
    );
  }

  static async purchase(
    member: GuildMember,
    item: ShopItem,
    variantId?: string,
    quantity = 1,
  ): Promise<PurchaseResult> {
    const result = await this.purchaseByUserId({
      userId: member.id,
      itemId: item.id,
      variantId,
      quantity,
      resolveMember: async () => member,
    });
    if ('reason' in result) return { ok: false, reason: toLegacyFailure(result.reason) };
    return { ok: true, expiresAt: result.expiresAt, wallet: result.wallet };
  }

  static ownedCardThemes(userId: string): Promise<string[]> {
    return UserService.ownedCardThemes(userId);
  }

  static async catalogState(userId: string) {
    const [wallet, ownedCardThemes, packsRetired, tcgOpen] = await Promise.all([
      this.getWallet(userId),
      this.ownedCardThemes(userId),
      tcgGateway.peakHuntersRetired(),
      tcgGateway.tcgOpen().catch(() => false),
    ]);
    return { wallet, ownedCardThemes, packsRetired, tcgOpen };
  }

  static async getWallet(userId: string): Promise<ShopWallet> {
    const [balance, spent] = await Promise.all([
      this.getBalance(userId),
      PackBudgetRepository.spent(userId, parisWeekKey(new Date())),
    ]);
    return { balance, packBudgetLeft: Math.max(0, PACK_WEEKLY_BUDGET - spent) };
  }

  static async getBalance(userId: string): Promise<number> {
    const user = await UserModel.findOne({ discordId: userId }, { 'profil.money': 1 });
    return Math.floor(user?.profil?.money ?? 0);
  }

  static async expireDue(guild: Guild): Promise<number> {
    const due = await ShopRentalRepository.findExpired();
    let revoked = 0;

    for (const rental of due) {
      try {
        await revokeItem(guild, rental.userId, rental.itemId, rental.variantId);
        if (await ShopRentalRepository.removeExpired(rental)) revoked++;
      } catch (err) {
        console.error(`[Shop] Expiration échouée pour ${rental.userId}/${rental.itemId}:`, err);
      }
    }

    return revoked;
  }
}
