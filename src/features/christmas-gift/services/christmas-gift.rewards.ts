import type { ChristmasGiftDraw, ChristmasGiftPackTier, ChristmasGiftTierId } from '../christmas-gift.types';

export type RandomSource = () => number;

interface Range {
  min: number;
  max: number;
}

export interface ChristmasGiftTierConfig {
  id: ChristmasGiftTierId;
  label: string;
  emoji: string;
  accentColor: number;
  weight: number;
  money: Range;
  packs: Record<ChristmasGiftPackTier, Range>;
  tickets: Record<ChristmasGiftPackTier, Range>;
}

export const CHRISTMAS_GIFT_MONEY_STEP = 5;

export const CHRISTMAS_GIFT_TABLE: readonly ChristmasGiftTierConfig[] = [
  {
    id: 'genereux',
    label: 'Cadeau Généreux',
    emoji: '🎁',
    accentColor: 0x2e9e5b,
    weight: 55,
    money: { min: 120, max: 180 },
    packs: { falaise: { min: 2, max: 2 }, sommet: { min: 1, max: 1 } },
    tickets: { falaise: { min: 2, max: 3 }, sommet: { min: 1, max: 1 } },
  },
  {
    id: 'grand-cru',
    label: 'Grand Cru de Noël',
    emoji: '🥂',
    accentColor: 0xc0392b,
    weight: 28,
    money: { min: 200, max: 280 },
    packs: { falaise: { min: 2, max: 3 }, sommet: { min: 2, max: 2 } },
    tickets: { falaise: { min: 3, max: 4 }, sommet: { min: 2, max: 2 } },
  },
  {
    id: 'tresor',
    label: 'Trésor du Sommet',
    emoji: '🏔️',
    accentColor: 0x3b82f6,
    weight: 13,
    money: { min: 350, max: 480 },
    packs: { falaise: { min: 2, max: 2 }, sommet: { min: 3, max: 4 } },
    tickets: { falaise: { min: 4, max: 4 }, sommet: { min: 3, max: 4 } },
  },
  {
    id: 'jackpot',
    label: 'Jackpot du Père Noël',
    emoji: '🎅',
    accentColor: 0xf5c542,
    weight: 4,
    money: { min: 750, max: 1000 },
    packs: { falaise: { min: 3, max: 3 }, sommet: { min: 6, max: 6 } },
    tickets: { falaise: { min: 5, max: 5 }, sommet: { min: 6, max: 6 } },
  },
];

export function christmasGiftTier(id: ChristmasGiftTierId): ChristmasGiftTierConfig {
  const tier = CHRISTMAS_GIFT_TABLE.find(entry => entry.id === id);
  if (!tier) throw new Error(`palier de cadeau inconnu : ${id}`);
  return tier;
}

const unit = (random: RandomSource) => Math.min(Math.max(random(), 0), 1 - Number.EPSILON);

function pickInt({ min, max }: Range, random: RandomSource, step = 1): number {
  const slots = Math.floor((max - min) / step) + 1;
  return min + Math.floor(unit(random) * slots) * step;
}

function pickTier(random: RandomSource): ChristmasGiftTierConfig {
  const total = CHRISTMAS_GIFT_TABLE.reduce((sum, tier) => sum + tier.weight, 0);
  let roll = unit(random) * total;
  for (const tier of CHRISTMAS_GIFT_TABLE) {
    roll -= tier.weight;
    if (roll < 0) return tier;
  }
  return CHRISTMAS_GIFT_TABLE[CHRISTMAS_GIFT_TABLE.length - 1];
}

export function drawChristmasGift(random: RandomSource = Math.random): ChristmasGiftDraw {
  const tier = pickTier(random);
  return {
    tier: tier.id,
    rewards: {
      money: pickInt(tier.money, random, CHRISTMAS_GIFT_MONEY_STEP),
      packs: { falaise: pickInt(tier.packs.falaise, random), sommet: pickInt(tier.packs.sommet, random) },
      tickets: { falaise: pickInt(tier.tickets.falaise, random), sommet: pickInt(tier.tickets.sommet, random) },
    },
  };
}
