import { SKINS, skinOffer } from '../../shared/ascension/skins';
import { listPaidThemes } from '../user/services/profile-card/engine/themes';
import { customEmoji } from '../../shared/discord/custom-emojis';

export interface ShopVariant {
  id: string;
  label: string;
  color: number;
  secondaryColor?: number;
  emoji: string;
}

const THEME_SWATCHES = [0xe67e22, 0x9b59b6, 0x1abc9c, 0xe74c3c, 0x3498db, 0xf1c40f];

export type ShopCategoryId = 'packs' | 'cosmetics';

export interface ShopCategory {
  id: ShopCategoryId;
  label: string;
  emoji: string;
}

export const SHOP_CATEGORIES: ShopCategory[] = [
  { id: 'packs', label: 'Packs', emoji: '🎁' },
  { id: 'cosmetics', label: 'Cosmétiques', emoji: '🎨' },
];

export interface ShopItem {
  id: string;
  category: ShopCategoryId;
  label: string;
  emoji: string;
  description: string;
  price: number;
  /** Absent = consommable : rien à révoquer, rien à faire expirer. */
  durationDays?: number;
  variants?: ShopVariant[];
  /** La variante est une couleur libre choisie par le joueur, encodée `RRGGBB` ou `RRGGBB-RRGGBB`. */
  colorPicker?: boolean;
  soon?: boolean;
  /** Design de carte débloqué à vie : un seul achat, ni location, ni expiration. */
  cardTheme?: string;
  ascensionSkin?: string;
}

/** Designs vendus à vie et leur prix, réglés ici seulement : la location `profile-theme` n'en dépend pas. */
export const PERMANENT_CARD_THEME_PRICES: Readonly<Record<string, number>> = {
  '2026': 750,
};

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'role-color',
    category: 'cosmetics',
    label: 'Rôle coloré',
    emoji: '🎨',
    description: 'Ton rôle perso, à la couleur de ton choix.',
    price: 40,
    durationDays: 30,
    colorPicker: true,
  },
  {
    id: 'pack-sentier',
    category: 'packs',
    label: 'Pack Sentier',
    get emoji() { return customEmoji('sentierTier', '🥾'); },
    description: '3 cartes au tirage normal.',
    price: 15,
  },
  {
    id: 'pack-falaise',
    category: 'packs',
    label: 'Pack Falaise',
    get emoji() { return customEmoji('falaiseTier', '🧗'); },
    description: '5 cartes, la dernière avec de meilleures chances de Rare et d’Épique.',
    price: 25,
  },
  {
    id: 'pack-sommet',
    category: 'packs',
    label: 'Pack Sommet',
    get emoji() { return customEmoji('sommetTier', '🏔️'); },
    description: '5 cartes, la dernière Épique ou Légendaire garantie.',
    price: 45,
  },
  ...SKINS.map((skin): ShopItem => ({
    ...skinOffer(skin),
    category: 'cosmetics',
    emoji: skin.emoji,
    ascensionSkin: skin.id,
  })),
  {
    id: 'profile-theme',
    category: 'cosmetics',
    label: 'Design de carte',
    emoji: '🪪',
    description: 'Un autre design pour les images de tes commandes (/me, /rl), visible par tout le salon.',
    price: 50,
    durationDays: 30,
    variants: themeVariants(),
    soon: themeVariants().length === 0,
  },
  ...permanentThemeItems(),
];

export function permanentThemeItemId(themeId: string): string {
  return `card-theme-${themeId}`;
}

function permanentThemeItems(): ShopItem[] {
  return listPaidThemes()
    .filter(theme => PERMANENT_CARD_THEME_PRICES[theme.id] !== undefined)
    .map(theme => ({
      id: permanentThemeItemId(theme.id),
      category: 'cosmetics',
      label: `Design ${theme.label}`,
      emoji: '🪪',
      description: 'Un autre design pour les images de tes commandes (/me, /rl) : équipe-le ou retire-le à volonté.',
      price: PERMANENT_CARD_THEME_PRICES[theme.id],
      cardTheme: theme.id,
    }));
}

/**
 * Acheter un design ne l'équipe pas. La location ne couvre qu'un design à la fois : le design équipé reste
 * s'il s'agit de celui qui vient d'être loué ou d'un design acheté à vie, sinon la carte repasse au design gratuit.
 */
export function cardThemeAfterPurchase(equipped: string | null, purchased: string, ownedForever: readonly string[] = []): string | null {
  return equipped === purchased || (equipped !== null && ownedForever.includes(equipped)) ? equipped : null;
}

/** Les designs loués sont les images d'`assets/cards/` qui ne sont pas vendues à vie — voir `profile-card/engine/themes.ts`. */
function themeVariants(): ShopVariant[] {
  return listPaidThemes().filter(theme => PERMANENT_CARD_THEME_PRICES[theme.id] === undefined).map((theme, i) => ({
    id: theme.id,
    label: theme.label,
    color: THEME_SWATCHES[i % THEME_SWATCHES.length],
    emoji: '🪪',
  }));
}

/** `pack-falaise` → `falaise`, sinon undefined. */
export function packTierOf(item: ShopItem): string | undefined {
  return item.id.startsWith('pack-') ? item.id.slice('pack-'.length) : undefined;
}

export function findCategory(id: string | undefined): ShopCategory {
  return SHOP_CATEGORIES.find(c => c.id === id) ?? SHOP_CATEGORIES[0];
}

export function itemsOf(category: ShopCategoryId): ShopItem[] {
  return SHOP_ITEMS.filter(i => i.category === category);
}

export const permanentId = (item: ShopItem) => item.ascensionSkin ?? item.cardTheme;

export function findItem(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find(i => i.id === id);
}

export function findVariant(item: ShopItem, id: string): ShopVariant | undefined {
  if (item.colorPicker) return parseColorVariant(id);
  return item.variants?.find(v => v.id === id);
}

export const COLOR_PRESETS: { label: string; emoji: string; color: number }[] = [
  { label: 'Écarlate',  emoji: '🔴', color: 0xe74c3c },
  { label: 'Ambre',     emoji: '🟠', color: 0xf39c12 },
  { label: 'Soleil',    emoji: '🟡', color: 0xf1c40f },
  { label: 'Émeraude',  emoji: '🟢', color: 0x2ecc71 },
  { label: 'Océan',     emoji: '🔵', color: 0x3498db },
  { label: 'Améthyste', emoji: '🟣', color: 0x9b59b6 },
  { label: 'Rose',      emoji: '🌸', color: 0xff6fb5 },
  { label: 'Neige',     emoji: '⚪', color: 0xf5f6fa },
];

/** `#f80`, `F80`, `#ff8800` → 0xff8800. Le noir pur devient 0x010101 : pour Discord, 0 veut dire « sans couleur ». */
export function parseHex(input: string): number | undefined {
  const hex = input.trim().replace(/^#/, '');
  const full = /^[0-9a-f]{3}$/i.test(hex) ? [...hex].map(c => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return undefined;
  return parseInt(full, 16) || 0x010101;
}

export function formatHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0').toUpperCase()}`;
}

export function colorVariantId(primary: number, secondary?: number): string {
  const part = (c: number) => c.toString(16).padStart(6, '0');
  return secondary === undefined ? part(primary) : `${part(primary)}-${part(secondary)}`;
}

export function parseColorVariant(id: string): ShopVariant | undefined {
  const [rawPrimary, rawSecondary, ...rest] = id.split('-');
  if (rest.length > 0) return undefined;
  const color = parseHex(rawPrimary);
  if (color === undefined) return undefined;
  const secondaryColor = rawSecondary === undefined ? undefined : parseHex(rawSecondary);
  if (rawSecondary !== undefined && secondaryColor === undefined) return undefined;

  const preset = secondaryColor === undefined ? COLOR_PRESETS.find(p => p.color === color) : undefined;
  return {
    id: colorVariantId(color, secondaryColor),
    label: preset?.label ?? (secondaryColor === undefined ? formatHex(color) : `${formatHex(color)} → ${formatHex(secondaryColor)}`),
    color,
    secondaryColor,
    emoji: preset?.emoji ?? '🎨',
  };
}

export const MAX_QUANTITY = 6;

/** Dépense maximale en packs par joueur et par semaine (lundi → dimanche, Paris) — voir docs/shop.md §4. */
export const PACK_WEEKLY_BUDGET = 200;

export interface ShopWallet {
  balance: number;
  packBudgetLeft: number;
}

export function clampQuantity(qty: number): number {
  if (!Number.isFinite(qty)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(qty)));
}

/** « 3 mois » pour une location, « ×3 » pour un consommable. */
export function quantityLabel(item: ShopItem, qty: number): string {
  if (!item.durationDays) return `×${qty}`;
  const months = (item.durationDays * qty) / 30;
  return months === 1 ? '1 mois' : `${months} mois`;
}
