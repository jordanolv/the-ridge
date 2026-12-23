import { availableRarity, type TcgBoosterSlot, type TcgRarity } from '../tcg.types';

export { availableRarity };

export interface TcgDrawableCard {
  id: string;
  rarity: TcgRarity;
}

export type TcgRandom = (max: number) => number;

function rollRarity(slot: TcgBoosterSlot, random: TcgRandom): TcgRarity {
  const total = slot.weights.reduce((sum, { weight }) => sum + weight, 0);
  let roll = random(total);
  for (const { rarity, weight } of slot.weights) {
    if (roll < weight) return rarity;
    roll -= weight;
  }
  return slot.weights[slot.weights.length - 1].rarity;
}

export function drawBooster<T extends TcgDrawableCard>(pool: readonly T[], slots: readonly TcgBoosterSlot[], random: TcgRandom): T[] {
  const byRarity = new Map<TcgRarity, T[]>();
  for (const card of pool) byRarity.set(card.rarity, [...(byRarity.get(card.rarity) ?? []), card]);
  const present = new Set(byRarity.keys());
  return slots.map(slot => {
    const rarity = availableRarity(rollRarity(slot, random), present);
    if (!rarity) throw new Error('booster sans carte');
    const candidates = byRarity.get(rarity)!;
    return candidates[random(candidates.length)];
  });
}
