import type { Guild, GuildMember } from 'discord.js';
import type { BotClient } from '../../../bot/client';
import { getGuildId } from '../../../shared/guild';
import { peakHuntersGateway, type PeakHuntersGateway } from '../../../shared/peak-hunters';
import {
  findVariant,
  packTierOf,
  shopGateway,
  type ShopGateway,
  type ShopWalletSnapshot,
} from '../../../shared/shop';
import type {
  ExpeditionTierName,
  ShopBuyResult,
  ShopSummary,
  ShopWalletInfo,
} from '../activity.types';
import { hexColor } from './hex-color';
import { shopPublications } from './shop-publication.runtime';
import type { PublishedShopPurchase } from './shop-publication.view';
import { tcgGateway } from '../../../shared/tcg';

export interface ActivityShopDeps {
  shop: ShopGateway;
  peakHunters: PeakHuntersGateway;
  resolveGuild(): Promise<Guild | null>;
  resolveMember(userId: string): Promise<GuildMember | null>;
  packsRetired?(): Promise<boolean>;
  tcgOpen?(): Promise<boolean>;
  publishPurchase?(purchase: PublishedShopPurchase): Promise<unknown>;
}

function serializeWallet(wallet: ShopWalletSnapshot): ShopWalletInfo {
  return {
    balance: wallet.balance,
    packBudget: {
      spent: wallet.packBudget.spent,
      remaining: wallet.packBudget.remaining,
      limit: wallet.packBudget.limit,
      resetAt: wallet.packBudget.resetAt.getTime(),
    },
  };
}

function guildFromClient(client: BotClient): Promise<Guild | null> {
  try {
    return client.guilds.fetch(getGuildId()).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

export function activityShopDeps(client: BotClient): ActivityShopDeps {
  return {
    shop: shopGateway,
    peakHunters: peakHuntersGateway,
    packsRetired: () => tcgGateway.peakHuntersRetired(),
    tcgOpen: () => tcgGateway.tcgOpen().catch(() => false),
    resolveGuild: () => guildFromClient(client),
    resolveMember: async userId => {
      const guild = await guildFromClient(client);
      return guild ? guild.members.fetch(userId).catch(() => null) : null;
    },
    publishPurchase: purchase => shopPublications(client).publish(purchase),
  };
}

export class ActivityShopService {
  static async summary(client: BotClient, userId: string): Promise<ShopSummary> {
    return this.summaryWith(activityShopDeps(client), userId);
  }

  static async summaryWith(deps: ActivityShopDeps, userId: string): Promise<ShopSummary> {
    const [open, wallet, rentals, packStock, activeCardTheme, ownedCardThemes, ownedSkinIds, guild, packsRetired, tcgOpen] = await Promise.all([
      deps.shop.isOpen(),
      deps.shop.wallet(userId),
      deps.shop.activeRentals(userId),
      deps.peakHunters.packStock(userId),
      deps.shop.activeCardTheme(userId),
      deps.shop.ownedCardThemes(userId),
      deps.shop.ownedSkinIds(userId),
      deps.resolveGuild(),
      deps.packsRetired?.() ?? false,
      deps.tcgOpen?.() ?? false,
    ]);
    const items = deps.shop.items().filter(item => !(packsRetired && packTierOf(item)));

    const rentalByItem = new Map(rentals.map(r => [r.itemId, r]));
    const tiersById = new Map(deps.peakHunters.tiers().map(t => [t.id, t]));

    return {
      open,
      wallet: serializeWallet(wallet),
      maxQuantity: deps.shop.maxQuantity(),
      supportsGradient: deps.shop.supportsGradient(guild),
      categories: deps.shop
        .categories()
        .filter(category => !packsRetired || items.some(item => item.category === category.id))
        .map(({ id, label }) => ({ id, label })),
      items: items.map(item => {
        const packTier = (packTierOf(item) as ExpeditionTierName | undefined) ?? null;
        const rental = rentalByItem.get(item.id);
        const rentalVariant = rental?.variantId ? findVariant(item, rental.variantId) : undefined;
        return {
          id: item.id,
          category: item.category,
          label: item.label,
          description: item.description,
          price: item.price,
          durationDays: item.durationDays ?? null,
          soon: Boolean(item.soon),
          packTier,
          packCards: packTier ? (tiersById.get(packTier)?.cards ?? null) : null,
          ownedPacks: packTier ? packStock[packTier] : null,
          colorPicker: Boolean(item.colorPicker),
          variants: (item.variants ?? []).map(variant => ({
            id: variant.id,
            label: variant.label,
            color: hexColor(variant.color),
            ...(variant.secondaryColor !== undefined ? { secondaryColor: hexColor(variant.secondaryColor) } : {}),
          })),
          activeRental: rental
            ? {
                variantId: rental.variantId,
                variantLabel: rentalVariant?.label ?? rental.variantId,
                expiresAt: rental.expiresAt.getTime(),
              }
            : null,
          ...(item.ascensionSkin ? { ascensionSkin: { id: item.ascensionSkin, owned: ownedSkinIds.includes(item.ascensionSkin) } } : {}),
          forever: item.cardTheme ? { themeId: item.cardTheme, owned: ownedCardThemes.includes(item.cardTheme) } : null,
        };
      }),
      colorPresets: deps.shop.colorPresets().map(preset => ({
        id: preset.id,
        label: preset.label,
        color: hexColor(preset.color),
      })),
      packStock,
      activeCardTheme,
      packsReplacedByTcg: packsRetired && tcgOpen,
    };
  }

  static async buy(
    client: BotClient,
    userId: string,
    input: { itemId: string; variantId?: string; quantity?: number; requestId: string },
  ): Promise<ShopBuyResult> {
    return this.buyWith(activityShopDeps(client), userId, input);
  }

  static async buyWith(
    deps: ActivityShopDeps,
    userId: string,
    input: { itemId: string; variantId?: string; quantity?: number; requestId: string },
  ): Promise<ShopBuyResult> {
    if (input.itemId === 'role-color' && input.variantId?.includes('-')) {
      const guild = await deps.resolveGuild();
      if (!deps.shop.supportsGradient(guild)) {
        const wallet = await deps.shop.wallet(userId).catch(() => null);
        return { ok: false, reason: 'variant', ...(wallet ? { wallet: serializeWallet(wallet) } : {}) };
      }
    }

    const result = await deps.shop.purchase({
      userId,
      itemId: input.itemId,
      variantId: input.variantId,
      quantity: input.quantity,
      requestId: input.requestId,
      resolveMember: () => deps.resolveMember(userId),
    });

    if ('reason' in result) {
      const wallet = await deps.shop.wallet(userId).catch(() => null);
      return {
        ok: false,
        reason: result.reason,
        ...(wallet ? { wallet: serializeWallet(wallet) } : {}),
      };
    }

    if (!result.replayed && deps.publishPurchase) {
      void Promise.resolve()
        .then(() =>
          deps.publishPurchase!({
            userId,
            requestId: input.requestId,
            item: result.item,
            variant: result.variant,
            quantity: result.quantity,
            total: result.total,
            expiresAt: result.expiresAt,
          }),
        )
        .catch(error => console.error('[Activity] écho d’achat boutique :', error));
    }

    const packStock = await deps.peakHunters.packStock(userId).catch(() => ({ sentier: 0, falaise: 0, sommet: 0 }));
    const packTier = (packTierOf(result.item) as ExpeditionTierName | undefined) ?? null;

    return {
      ok: true,
      replayed: result.replayed,
      itemId: result.item.id,
      itemLabel: result.item.label,
      category: result.item.category,
      variantId: result.variant?.id ?? null,
      variantLabel: result.variant?.label ?? null,
      quantity: result.quantity,
      total: result.total,
      expiresAt: result.expiresAt ? result.expiresAt.getTime() : null,
      forever: Boolean(result.item.cardTheme || result.item.ascensionSkin),
      ...(result.item.ascensionSkin ? { ascensionSkin: result.item.ascensionSkin } : {}),
      packTier,
      wallet: serializeWallet(result.wallet),
      packStock,
    };
  }
}
