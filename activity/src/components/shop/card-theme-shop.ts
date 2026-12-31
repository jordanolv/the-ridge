import type { ShopItemInfo, ShopVariantInfo } from '../../../../src/features/activity/activity.types';

export const PROFILE_THEME_ITEM_ID = 'profile-theme';

export type CardThemeOffer =
  | {
      key: string;
      kind: 'forever';
      themeId: string;
      label: string;
      shortLabel: string;
      description: string;
      price: number;
      owned: boolean;
      color: string;
      item: ShopItemInfo;
    }
  | {
      key: string;
      kind: 'rental';
      themeId: string;
      label: string;
      shortLabel: string;
      description: string;
      price: number;
      durationDays: number;
      activeExpiresAt: number | null;
      color: string;
      item: ShopItemInfo;
      variant: ShopVariantInfo;
    };

export interface CardThemeGroup {
  title: string;
  offers: CardThemeOffer[];
  fallbackItem: ShopItemInfo | null;
}

export type CosmeticEntry =
  | { kind: 'item'; item: ShopItemInfo }
  | { kind: 'card-themes'; group: CardThemeGroup };

const FOREVER_THEME_COLORS: Readonly<Record<string, string>> = {
  '2026': '#6EA9C3',
};

function shortThemeLabel(label: string): string {
  const stripped = label.replace(/^Design\s+/i, '').trim();
  return stripped.length > 0 ? stripped : label;
}

export function isCardThemeItem(item: ShopItemInfo): boolean {
  return item.id === PROFILE_THEME_ITEM_ID || item.forever !== null;
}

export function buildCardThemeGroup(items: readonly ShopItemInfo[]): CardThemeGroup | null {
  const rentalItem = items.find(item => item.id === PROFILE_THEME_ITEM_ID) ?? null;
  const foreverItems = items.filter(item => item.forever !== null);

  if (!rentalItem && foreverItems.length === 0) return null;

  const foreverOffers: CardThemeOffer[] = foreverItems.map(item => {
    const forever = item.forever!;
    return {
      key: `forever:${forever.themeId}`,
      kind: 'forever',
      themeId: forever.themeId,
      label: item.label,
      shortLabel: shortThemeLabel(item.label),
      description: item.description,
      price: item.price,
      owned: forever.owned,
      color: FOREVER_THEME_COLORS[forever.themeId] ?? '#67e8f9',
      item,
    };
  });

  const rentalOffers: CardThemeOffer[] =
    rentalItem && !rentalItem.soon && rentalItem.variants.length > 0
      ? rentalItem.variants.map(variant => ({
          key: `rental:${variant.id}`,
          kind: 'rental',
          themeId: variant.id,
          label: variant.label,
          shortLabel: shortThemeLabel(variant.label),
          description: rentalItem.description,
          price: rentalItem.price,
          durationDays: rentalItem.durationDays ?? 30,
          activeExpiresAt:
            rentalItem.activeRental?.variantId === variant.id ? rentalItem.activeRental.expiresAt : null,
          color: variant.color,
          item: rentalItem,
          variant,
        }))
      : [];

  const offers = [...foreverOffers, ...rentalOffers];

  return {
    title: rentalItem?.label ?? 'Design de carte',
    offers,
    fallbackItem: offers.length === 0 ? rentalItem : null,
  };
}

export function partitionCosmetics(cosmetics: readonly ShopItemInfo[]): CosmeticEntry[] {
  const group = buildCardThemeGroup(cosmetics);
  const entries: CosmeticEntry[] = [];
  let insertedThemes = false;

  for (const item of cosmetics) {
    if (isCardThemeItem(item)) {
      if (!insertedThemes && group) {
        entries.push({ kind: 'card-themes', group });
        insertedThemes = true;
      }
      continue;
    }
    entries.push({ kind: 'item', item });
  }

  return entries;
}
