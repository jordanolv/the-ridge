import {
  COLOR_ROLE_ITEM_ID,
  PROFILE_THEME_ITEM_ID,
  colorRolePresets,
  colorVariantId,
  formatHex,
  parseColorVariant,
  parseHex,
  type DailyClaimExecution,
  type DailyClaimOutcome,
  type DailyStatusSnapshot,
  type MemberPeakHuntersStock,
  type MemberRentalSnapshot,
  type ProfileTheme,
  type ShopVariant,
} from '../../../shared/inventory/member-inventory';
import type { ActivityUser } from '../activity.types';
import { normalizeBagLayout } from '../inventory-bag';
import type {
  BagSlot,
  ColorRoleBlockReason,
  ColorRoleState,
  DailyClaimResult,
  DailyStatus,
  EquipThemeResult,
  InventorySummary,
  SaveBagLayoutResult,
  UpdateColorRoleResult,
} from '../inventory.types';
import { mountainImagePath } from './mountain-image';
import { rarityInfo } from './rarities';

export interface ActivityInventoryDeps {
  now: () => Date;
  isMember: (userId: string) => Promise<boolean>;
  supportsGradient: () => boolean;
  canManageColorRole: (userId: string) => Promise<boolean>;
  readDailyStatus: (userId: string, now: Date) => Promise<DailyStatusSnapshot>;
  claimDaily: (userId: string, displayName: string) => Promise<DailyClaimExecution>;
  publishDailyEcho?: (userId: string, execution: DailyClaimOutcome) => Promise<unknown>;
  readStock: (userId: string) => Promise<MemberPeakHuntersStock>;
  readRentals: (userId: string, now: Date) => Promise<MemberRentalSnapshot[]>;
  findActiveRental: (userId: string, itemId: string, now: Date) => Promise<{ variantId?: string; expiresAt: Date } | null>;
  updateRentalVariant: (userId: string, itemId: string, variantId: string, now: Date) => Promise<boolean>;
  readBalance: (userId: string) => Promise<number>;
  readCardTheme: (userId: string) => Promise<{ hasAccount: boolean; cardTheme: string | null }>;
  readOwnedCardThemes: (userId: string) => Promise<string[]>;
  writeCardTheme: (userId: string, themeId: string | null) => Promise<boolean>;
  replaceCardThemeIf: (userId: string, expectedThemeId: string, nextThemeId: string | null) => Promise<void>;
  listThemes: () => ProfileTheme[];
  defaultThemeId: () => string;
  renderThemePreview: (user: ActivityUser, theme: ProfileTheme) => Promise<Buffer>;
  applyColorRole: (userId: string, variant: ShopVariant) => Promise<void>;
  revokeColorRole: (userId: string) => Promise<void>;
  readBagLayout: (userId: string) => Promise<BagSlot[]>;
  writeBagLayout: (userId: string, slots: BagSlot[]) => Promise<void>;
}

export type ThemePreviewResult =
  | { ok: true; png: Buffer }
  | { ok: false; reason: 'unknown-theme' | 'not-owned' };

function buildColorRoleState(
  rental: { variantId?: string; expiresAt: Date } | null,
  options: { isMember: boolean; canManage: boolean; supportsGradient: boolean },
): ColorRoleState {
  const presets = colorRolePresets();
  if (!rental) {
    return {
      active: false,
      canEdit: false,
      blockedReason: 'no-rental',
      supportsGradient: options.supportsGradient,
      primaryHex: null,
      secondaryHex: null,
      label: null,
      expiresAt: null,
      presets,
    };
  }

  const parsed = rental.variantId ? parseColorVariant(rental.variantId) : undefined;
  let blockedReason: ColorRoleBlockReason | null = null;
  if (!options.isMember) blockedReason = 'not-member';
  else if (!options.canManage) blockedReason = 'missing-permission';

  return {
    active: true,
    canEdit: blockedReason === null,
    blockedReason,
    supportsGradient: options.supportsGradient,
    primaryHex: parsed ? formatHex(parsed.color) : null,
    secondaryHex: parsed?.secondaryColor !== undefined ? formatHex(parsed.secondaryColor) : null,
    label: parsed?.label ?? null,
    expiresAt: rental.expiresAt.getTime(),
    presets,
  };
}

export async function buildInventorySummary(userId: string, deps: ActivityInventoryDeps): Promise<InventorySummary> {
  const now = deps.now();
  const [balance, peakHunters, rentals, cardThemeState, ownedForever, isMember, storedLayout] = await Promise.all([
    deps.readBalance(userId),
    deps.readStock(userId),
    deps.readRentals(userId, now),
    deps.readCardTheme(userId),
    deps.readOwnedCardThemes(userId),
    deps.isMember(userId),
    deps.readBagLayout(userId),
  ]);

  const themeRental = rentals.find(rental => rental.itemId === PROFILE_THEME_ITEM_ID) ?? null;
  const colorRental = rentals.find(rental => rental.itemId === COLOR_ROLE_ITEM_ID) ?? null;
  const canManage = colorRental && isMember ? await deps.canManageColorRole(userId) : false;

  const defaultId = deps.defaultThemeId();
  const catalogThemes = deps.listThemes();
  const ownedPaidId = themeRental?.variantId ?? null;
  const ownedIds = new Set<string>([defaultId, ...ownedForever.filter(id => catalogThemes.some(theme => theme.id === id))]);
  if (ownedPaidId && catalogThemes.some(theme => theme.id === ownedPaidId)) ownedIds.add(ownedPaidId);

  const storedTheme = cardThemeState.cardTheme;
  const activeId = storedTheme && ownedIds.has(storedTheme) ? storedTheme : defaultId;

  const items = catalogThemes.map(theme => {
    const isDefault = theme.id === defaultId;
    const forever = !isDefault && ownedForever.includes(theme.id);
    return {
      id: theme.id,
      label: theme.label,
      isDefault,
      owned: ownedIds.has(theme.id),
      equipped: theme.id === activeId,
      expiresAt: !forever && themeRental && theme.id === ownedPaidId ? themeRental.expiresAt.getTime() : null,
      forever,
      style: {
        panelColor: theme.style.panelColor,
        panelOpacity: theme.style.panelOpacity,
        accent: theme.style.accent,
      },
    };
  });

  return {
    balance,
    peakHunters,
    themes: {
      activeId,
      items,
      hasOwnedPaidThemes: items.some(theme => !theme.isDefault && theme.owned),
    },
    colorRole: buildColorRoleState(colorRental, {
      isMember,
      canManage,
      supportsGradient: deps.supportsGradient(),
    }),
    bagLayout: normalizeBagLayout(storedLayout) ?? [],
  };
}

export async function saveInventoryBagLayout(userId: string, input: unknown, deps: ActivityInventoryDeps): Promise<SaveBagLayoutResult> {
  const bagLayout = normalizeBagLayout(input);
  if (!bagLayout) return { ok: false, reason: 'invalid-layout' };
  if (!(await deps.isMember(userId))) return { ok: false, reason: 'not-member' };

  await deps.writeBagLayout(userId, bagLayout);
  return { ok: true, bagLayout };
}

export function readActivityDailyStatus(userId: string, deps: ActivityInventoryDeps): Promise<DailyStatus> {
  return deps.readDailyStatus(userId, deps.now());
}

export async function claimActivityDaily(user: ActivityUser, deps: ActivityInventoryDeps): Promise<DailyClaimResult> {
  if (!(await deps.isMember(user.id))) {
    return { ok: false, reason: 'not-member', daily: await deps.readDailyStatus(user.id, deps.now()) };
  }

  const execution = await deps.claimDaily(user.id, user.displayName);
  if ('reason' in execution) {
    return { ok: false, reason: execution.reason, daily: execution.status };
  }

  if (deps.publishDailyEcho) {
    void Promise.resolve()
      .then(() => deps.publishDailyEcho!(user.id, execution))
      .catch(error => console.error('[Activity] écho du daily :', error));
  }

  const mountain = execution.mountain
    ? {
        id: execution.mountain.mountainId,
        label: execution.mountain.mountainLabel,
        rarity: execution.mountain.rarity,
        rarityLabel: execution.mountain.rarityLabel,
        color: rarityInfo(execution.mountain.rarity).color,
        image: mountainImagePath(execution.mountain.mountainId, 'thumb'),
        isDuplicate: execution.mountain.isDuplicate,
        fragmentsGained: execution.mountain.fragmentsGained,
        expeditionsAwarded: execution.mountain.expeditionsAwarded,
      }
    : null;

  return {
    ok: true,
    reward: {
      money: execution.money,
      xp: execution.xp,
      expeditions: { count: execution.expeditions.count, tiers: execution.expeditions.tiers },
      mountain,
      story: execution.story,
    },
    balance: execution.balance,
    daily: execution.status,
  };
}

export async function equipInventoryTheme(userId: string, themeId: string, deps: ActivityInventoryDeps): Promise<EquipThemeResult> {
  if (!(await deps.isMember(userId))) return { ok: false, reason: 'not-member' };

  const theme = deps.listThemes().find(candidate => candidate.id === themeId);
  if (!theme) return { ok: false, reason: 'unknown-theme' };

  const isDefault = theme.id === deps.defaultThemeId();
  const forever = !isDefault && (await deps.readOwnedCardThemes(userId)).includes(theme.id);
  if (!isDefault && !forever && !(await rentsTheme(userId, theme.id, deps))) return { ok: false, reason: 'not-owned' };

  const written = await deps.writeCardTheme(userId, isDefault ? null : theme.id);
  if (!written) return { ok: false, reason: 'no-account' };

  if (!isDefault && !forever) {
    const stillActive = await deps.findActiveRental(userId, PROFILE_THEME_ITEM_ID, deps.now());
    if (!stillActive || stillActive.variantId !== theme.id) {
      await deps.replaceCardThemeIf(userId, theme.id, null);
      return { ok: false, reason: 'not-owned' };
    }
  }

  return { ok: true, activeThemeId: theme.id };
}

export async function renderInventoryThemePreview(
  user: ActivityUser,
  themeId: string,
  deps: ActivityInventoryDeps,
): Promise<ThemePreviewResult> {
  const theme = deps.listThemes().find(candidate => candidate.id === themeId);
  if (!theme) return { ok: false, reason: 'unknown-theme' };

  if (theme.id !== deps.defaultThemeId() && !(await ownsTheme(user.id, theme.id, deps))) return { ok: false, reason: 'not-owned' };

  return { ok: true, png: await deps.renderThemePreview(user, theme) };
}

async function rentsTheme(userId: string, themeId: string, deps: ActivityInventoryDeps): Promise<boolean> {
  const rental = await deps.findActiveRental(userId, PROFILE_THEME_ITEM_ID, deps.now());
  return rental?.variantId === themeId;
}

async function ownsTheme(userId: string, themeId: string, deps: ActivityInventoryDeps): Promise<boolean> {
  return (await deps.readOwnedCardThemes(userId)).includes(themeId) || rentsTheme(userId, themeId, deps);
}

export async function updateInventoryColorRole(
  userId: string,
  input: { primary: string; secondary?: string | null },
  deps: ActivityInventoryDeps,
): Promise<UpdateColorRoleResult> {
  if (!(await deps.isMember(userId))) return { ok: false, reason: 'not-member' };

  const now = deps.now();
  const rental = await deps.findActiveRental(userId, COLOR_ROLE_ITEM_ID, now);
  if (!rental) return { ok: false, reason: 'no-rental' };

  if (!(await deps.canManageColorRole(userId))) return { ok: false, reason: 'missing-permission' };

  const primary = parseHex(input.primary);
  if (primary === undefined) return { ok: false, reason: 'invalid-color' };

  const rawSecondary = typeof input.secondary === 'string' && input.secondary.trim() !== '' ? input.secondary : undefined;
  let secondary: number | undefined;
  if (rawSecondary !== undefined) {
    if (!deps.supportsGradient()) return { ok: false, reason: 'gradient-unavailable' };
    secondary = parseHex(rawSecondary);
    if (secondary === undefined) return { ok: false, reason: 'invalid-color' };
  }

  const variant = parseColorVariant(colorVariantId(primary, secondary));
  if (!variant) return { ok: false, reason: 'invalid-color' };

  try {
    await deps.applyColorRole(userId, variant);
  } catch {
    return { ok: false, reason: 'discord-error' };
  }

  const persisted = await deps.updateRentalVariant(userId, COLOR_ROLE_ITEM_ID, variant.id, deps.now());
  if (!persisted) {
    await deps.revokeColorRole(userId).catch(() => {});
    return { ok: false, reason: 'no-rental' };
  }

  return {
    ok: true,
    colorRole: buildColorRoleState(
      { variantId: variant.id, expiresAt: rental.expiresAt },
      { isMember: true, canManage: true, supportsGradient: deps.supportsGradient() },
    ),
  };
}
