import type { Guild, GuildMember } from 'discord.js';
import type {
  ShopCategory,
  ShopCategoryId,
  ShopItem,
  ShopVariant,
  ShopWallet,
} from '../../features/shop/catalog';
import type { ShopPurchaseFailure } from '../../features/shop/services/shop-purchase';

export type { ShopCategory, ShopCategoryId, ShopItem, ShopVariant, ShopWallet, ShopPurchaseFailure };

export interface ShopColorPreset {
  id: string;
  label: string;
  emoji: string;
  color: number;
}

export interface ShopPackBudgetStatus {
  spent: number;
  remaining: number;
  limit: number;
  resetAt: Date;
}

export interface ShopRentalSnapshot {
  itemId: string;
  variantId: string | null;
  expiresAt: Date;
}

export interface ShopWalletSnapshot {
  balance: number;
  packBudget: ShopPackBudgetStatus;
}

export interface ShopPurchaseRequest {
  userId: string;
  itemId: string;
  variantId?: string;
  quantity?: number;
  requestId?: string;
  resolveMember?: () => Promise<GuildMember | null>;
}

export type ShopPurchaseOutcome =
  | {
      ok: true;
      replayed: boolean;
      item: ShopItem;
      variant?: ShopVariant;
      quantity: number;
      total: number;
      expiresAt?: Date;
      wallet: ShopWalletSnapshot;
    }
  | {
      ok: false;
      reason: ShopPurchaseFailure;
    };

export interface ShopGateway {
  categories(): readonly ShopCategory[];
  items(): readonly ShopItem[];
  colorPresets(): readonly ShopColorPreset[];
  maxQuantity(): number;
  packWeeklyBudget(): number;
  isOpen(): Promise<boolean>;
  wallet(userId: string, now?: Date): Promise<ShopWalletSnapshot>;
  activeRentals(userId: string, now?: Date): Promise<ShopRentalSnapshot[]>;
  activeCardTheme(userId: string): Promise<string | null>;
  ownedCardThemes(userId: string): Promise<string[]>;
  ownedSkinIds(userId: string): Promise<string[]>;
  supportsGradient(guild: Guild | null): boolean;
  purchase(request: ShopPurchaseRequest): Promise<ShopPurchaseOutcome>;
}
