import type { ExpeditionTierName } from '../../../../src/features/activity/activity.types';
import type { ColorRoleState, InventorySummary, InventoryTheme } from '../../../../src/features/activity/inventory.types';

export const TIER_ORDER: readonly ExpeditionTierName[] = ['sentier', 'falaise', 'sommet'];

export const TIERS: Record<ExpeditionTierName, { label: string; tint: string }> = {
  sentier: { label: 'Sentier', tint: 'var(--color-tier-sentier)' },
  falaise: { label: 'Falaise', tint: 'var(--color-tier-falaise)' },
  sommet: { label: 'Sommet', tint: 'var(--color-tier-sommet)' },
};

export const EQUIPPED_THEME_KEY = 'equipped-theme';

export const CURRENCY_TINT = '#f5c542';
export const FRAGMENT_TINT = '#34d399';

/** Les locations de la boutique durent 30 jours : la jauge d'usure se lit sur cette période. */
export const RENTAL_PERIOD_MS = 30 * 86_400_000;

export type LockerItem =
  | { key: string; kind: 'pack'; tier: ExpeditionTierName; count: number }
  | { key: string; kind: 'ticket'; tier: ExpeditionTierName; count: number }
  | { key: string; kind: 'theme'; theme: InventoryTheme }
  | { key: 'color-role'; kind: 'color-role'; colorRole: ColorRoleState }
  | { key: 'currency'; kind: 'currency'; balance: number }
  | { key: 'fragments'; kind: 'fragments'; fragments: number; perTicket: number };

export const BAG_COLUMNS = { mobile: 4, desktop: 5 } as const;
const BAG_ROW_BLOCK = BAG_COLUMNS.mobile * BAG_COLUMNS.desktop;

export function bagItems(summary: InventorySummary): LockerItem[] {
  const { packs, expeditions } = summary.peakHunters;
  return [
    ...TIER_ORDER.filter(tier => packs[tier] > 0).map(tier => ({ key: `pack:${tier}`, kind: 'pack' as const, tier, count: packs[tier] })),
    ...TIER_ORDER.filter(tier => expeditions[tier] > 0).map(tier => ({
      key: `ticket:${tier}`,
      kind: 'ticket' as const,
      tier,
      count: expeditions[tier],
    })),
    ...summary.themes.items
      .filter(theme => theme.owned && !theme.isDefault)
      .map(theme => ({ key: `theme:${theme.id}`, kind: 'theme' as const, theme })),
  ];
}

/** Toujours une rangée libre au moins, en multiple de 4 et de 5 pour remplir la grille mobile comme desktop. */
export const bagCapacity = (itemCount: number) => Math.max(BAG_ROW_BLOCK, Math.ceil((itemCount + 1) / BAG_ROW_BLOCK) * BAG_ROW_BLOCK);

export function equippedTheme(summary: InventorySummary): InventoryTheme | null {
  return summary.themes.items.find(theme => theme.id === summary.themes.activeId) ?? null;
}

export function lockerItems(summary: InventorySummary): LockerItem[] {
  const theme = equippedTheme(summary);
  return [
    ...(theme ? [{ key: EQUIPPED_THEME_KEY, kind: 'theme' as const, theme }] : []),
    { key: 'color-role', kind: 'color-role', colorRole: summary.colorRole },
    { key: 'currency', kind: 'currency', balance: summary.balance },
    {
      key: 'fragments',
      kind: 'fragments',
      fragments: summary.peakHunters.fragments,
      perTicket: summary.peakHunters.fragmentsPerExpedition,
    },
    ...bagItems(summary),
  ];
}

export function rentalWear(expiresAt: number | null, now = Date.now()): number {
  if (!expiresAt) return 0;
  return Math.max(0, Math.min(1, (expiresAt - now) / RENTAL_PERIOD_MS));
}

export function remainingLabel(expiresAt: number, now = Date.now()): string {
  const hours = Math.max(0, Math.floor((expiresAt - now) / 3_600_000));
  if (hours >= 48) return `${Math.floor(hours / 24)} j`;
  if (hours >= 1) return `${hours} h`;
  return '< 1 h';
}
