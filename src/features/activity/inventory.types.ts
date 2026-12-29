import type { ExpeditionTierName } from './activity.types';

export type MountainRarityName = 'common' | 'rare' | 'epic' | 'legendary';

export interface DailyStatus {
  hasAccount: boolean;
  canClaim: boolean;
  nextAvailableAt: number | null;
  lastClaimedAt: number | null;
  totalDailies: number;
  streak: number;
}

export interface DailyMountainDrop {
  id: string;
  label: string;
  rarity: MountainRarityName;
  rarityLabel: string;
  color: string;
  image: string;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

export interface DailyReward {
  money: number;
  xp: number;
  expeditions: { count: number; tiers: ExpeditionTierName[] };
  mountain: DailyMountainDrop | null;
  story: string | null;
}

export type DailyClaimFailure = 'already-claimed' | 'no-account' | 'not-member';

export type DailyClaimResult =
  | { ok: true; reward: DailyReward; balance: number; daily: DailyStatus }
  | { ok: false; reason: DailyClaimFailure; daily: DailyStatus };

export interface ThemeStyleSummary {
  panelColor: string;
  panelOpacity: number;
  accent: string;
}

export interface InventoryTheme {
  id: string;
  label: string;
  isDefault: boolean;
  owned: boolean;
  equipped: boolean;
  expiresAt: number | null;
  /** Acheté à vie : ni location, ni expiration. */
  forever: boolean;
  style: ThemeStyleSummary;
}

export interface ColorPresetSummary {
  label: string;
  hex: string;
}

export type ColorRoleBlockReason = 'no-rental' | 'not-member' | 'missing-permission';

export interface ColorRoleState {
  active: boolean;
  canEdit: boolean;
  blockedReason: ColorRoleBlockReason | null;
  supportsGradient: boolean;
  primaryHex: string | null;
  secondaryHex: string | null;
  label: string | null;
  expiresAt: number | null;
  presets: ColorPresetSummary[];
}

/** Clé d'un objet du sac (`pack:sentier`, `ticket:falaise`, `theme:<id>`), `null` pour une case vide. */
export type BagSlot = string | null;

export interface InventorySummary {
  balance: number;
  peakHunters: {
    packs: Record<ExpeditionTierName, number>;
    expeditions: Record<ExpeditionTierName, number>;
    fragments: number;
    fragmentsPerExpedition: number;
  };
  themes: {
    activeId: string;
    items: InventoryTheme[];
    hasOwnedPaidThemes: boolean;
  };
  colorRole: ColorRoleState;
  bagLayout: BagSlot[];
}

export type EquipThemeFailure = 'unknown-theme' | 'not-owned' | 'no-account' | 'not-member';

export type EquipThemeResult =
  | { ok: true; activeThemeId: string }
  | { ok: false; reason: EquipThemeFailure };

export type UpdateColorRoleFailure =
  | 'no-rental'
  | 'not-member'
  | 'missing-permission'
  | 'invalid-color'
  | 'gradient-unavailable'
  | 'discord-error';

export type UpdateColorRoleResult =
  | { ok: true; colorRole: ColorRoleState }
  | { ok: false; reason: UpdateColorRoleFailure };

export type SaveBagLayoutFailure = 'invalid-layout' | 'not-member';

export type SaveBagLayoutResult =
  | { ok: true; bagLayout: BagSlot[] }
  | { ok: false; reason: SaveBagLayoutFailure };
