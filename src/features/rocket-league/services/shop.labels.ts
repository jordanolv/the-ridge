import { ShopLine } from '../rocket-league.types';
import { CREDITS_CURRENCY_ID, DAY_S, HOUR_S } from '../rocket-league.constants';

interface Rarity {
  label: string;
  color: string;
  emoji: string;
}

const RARITIES: Record<string, Rarity> = {
  Common: { label: 'Commun', color: '#b9bbbe', emoji: '⚪' },
  Uncommon: { label: 'Peu commun', color: '#9fb4c7', emoji: '⚪' },
  Rare: { label: 'Rare', color: '#7495ff', emoji: '🔵' },
  VeryRare: { label: 'Très rare', color: '#a98dfd', emoji: '🟣' },
  Import: { label: 'Import', color: '#e44b4b', emoji: '🔴' },
  Exotic: { label: 'Exotique', color: '#f0ca2a', emoji: '🟡' },
  BlackMarket: { label: 'Marché noir', color: '#e346c9', emoji: '💎' },
  Limited: { label: 'Limité', color: '#f08a3e', emoji: '🟠' },
  Premium: { label: 'Premium', color: '#6cd36c', emoji: '🟢' },
  Legacy: { label: 'Héritage', color: '#c9a8ff', emoji: '🟤' },
};

const NEUTRAL = '#8b93b8';

const SLOTS: Record<string, string> = {
  Body: 'Carrosserie',
  Decal: 'Sticker',
  Wheels: 'Roues',
  'Rocket Boost': 'Boost',
  'Goal Explosion': 'Explosion de but',
  Trail: 'Traînée',
  Topper: 'Chapeau',
  Antenna: 'Antenne',
  'Player Banner': 'Bannière',
  'Avatar Border': 'Bordure d\'avatar',
  'Engine Audio': 'Son moteur',
  'Paint Finish': 'Finition',
  'Player Anthem': 'Hymne',
  'Player Title': 'Titre',
};

const titleCase = (value: string) => value.toLowerCase().replace(/(^|[\s+/-])\p{L}/gu, (match) => match.toUpperCase());

export const rarityLabel = (rarity: string | null) => (rarity ? RARITIES[rarity]?.label ?? rarity : null);
export const rarityColor = (rarity: string | null) => (rarity && RARITIES[rarity]?.color) || NEUTRAL;
export const rarityEmoji = (rarity: string | null) => (rarity && RARITIES[rarity]?.emoji) || '▫️';
export const slotLabel = (slot: string | null) => (slot ? SLOTS[slot] ?? slot : null);

export function kindLabel(line: ShopLine): string | null {
  return slotLabel(line.slot) ?? (line.description ? titleCase(line.description) : null);
}

export function displayName(line: ShopLine): string {
  return line.name ?? 'Nouveauté';
}

export function unknownNameNote(line: ShopLine): string | null {
  return line.name ? null : `Nom pas encore connu${line.productId ? ` · #${line.productId}` : ''}`;
}

export function priceText(line: ShopLine): string {
  if (line.price === null) return 'Prix inconnu';
  if (line.price === 0) return 'Gratuit';
  const amount = line.price.toLocaleString('fr-FR');
  return line.currencyId === CREDITS_CURRENCY_ID ? amount : `${amount} (devise ${line.currencyId})`;
}

export function durationLabel(endDate: number | null, nowS: number): string | null {
  if (!endDate) return null;
  const left = endDate - nowS;
  if (left <= 0) return null;
  if (left < DAY_S) return `${Math.max(1, Math.round(left / HOUR_S))} H`;
  const days = Math.round(left / DAY_S);
  return `${days} ${days > 1 ? 'JOURS' : 'JOUR'}`;
}

export function formatShopDay(day: string): string {
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatParisDateTime(epochS: number): string {
  return new Date(epochS * 1000).toLocaleString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris',
  });
}
