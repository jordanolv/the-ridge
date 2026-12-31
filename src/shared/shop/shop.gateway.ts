import {
  COLOR_PRESETS,
  MAX_QUANTITY,
  PACK_WEEKLY_BUDGET,
  SHOP_CATEGORIES,
  SHOP_ITEMS,
  colorVariantId,
} from '../../features/shop/catalog';
import { PackBudgetRepository } from '../../features/shop/repositories/pack-budget.repository';
import { ShopRentalRepository } from '../../features/shop/repositories/shop-rental.repository';
import { supportsGradient as guildSupportsGradient } from '../../features/shop/services/color-role.service';
import { ShopService } from '../../features/shop/services/shop.service';
import UserModel from '../../features/user/models/user.model';
import { skinOwnership } from '../ascension/skin-ownership';
import { nextParisMondayUTC, parisWeekKey } from '../time/week-key';
import type { ShopColorPreset, ShopGateway, ShopWalletSnapshot } from './shop.types';

const SHARED_COLOR_PRESETS: readonly ShopColorPreset[] = COLOR_PRESETS.map(preset => ({
  id: colorVariantId(preset.color),
  label: preset.label,
  emoji: preset.emoji,
  color: preset.color,
}));

function buildWalletSnapshot(balance: number, packBudgetLeft: number, now: Date): ShopWalletSnapshot {
  const remaining = Math.max(0, Math.min(PACK_WEEKLY_BUDGET, packBudgetLeft));
  return {
    balance,
    packBudget: {
      spent: Math.max(0, PACK_WEEKLY_BUDGET - remaining),
      remaining,
      limit: PACK_WEEKLY_BUDGET,
      resetAt: nextParisMondayUTC(now),
    },
  };
}

export const shopGateway: ShopGateway = {
  categories: () => SHOP_CATEGORIES,

  items: () => SHOP_ITEMS,

  colorPresets: () => SHARED_COLOR_PRESETS,

  maxQuantity: () => MAX_QUANTITY,

  packWeeklyBudget: () => PACK_WEEKLY_BUDGET,

  isOpen: () => ShopService.isOpen(),

  async wallet(userId, now = new Date()) {
    const [balance, spent] = await Promise.all([
      ShopService.getBalance(userId),
      PackBudgetRepository.spent(userId, parisWeekKey(now)),
    ]);
    return buildWalletSnapshot(balance, Math.max(0, PACK_WEEKLY_BUDGET - spent), now);
  },

  async activeRentals(userId, now = new Date()) {
    const rentals = await ShopRentalRepository.activeOf(userId, now);
    return rentals.map(rental => ({
      itemId: rental.itemId,
      variantId: rental.variantId ?? null,
      expiresAt: new Date(rental.expiresAt),
    }));
  },

  async activeCardTheme(userId) {
    const user = await UserModel.findOne({ discordId: userId }, { 'profil.cardTheme': 1 }).lean();
    return user?.profil?.cardTheme ?? null;
  },

  ownedSkinIds: skinOwnership.ownedIds,
  ownedCardThemes: userId => ShopService.ownedCardThemes(userId),

  supportsGradient: guild => (guild ? guildSupportsGradient(guild) : false),

  async purchase(request) {
    const now = new Date();
    const result = await ShopService.purchaseByUserId(request);
    if ('reason' in result) return { ok: false, reason: result.reason };
    return {
      ok: true,
      replayed: result.replayed,
      item: result.item,
      variant: result.variant,
      quantity: result.quantity,
      total: result.total,
      expiresAt: result.expiresAt,
      wallet: buildWalletSnapshot(result.wallet.balance, result.wallet.packBudgetLeft, now),
    };
  },
};
