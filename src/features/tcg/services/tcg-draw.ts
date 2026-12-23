import { TCG_RARITIES, tcgRarityRank, type TcgBoosterSlot, type TcgRarity } from '../tcg.types';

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

/** Une rareté absente du contenu retombe sur la plus proche en dessous, sinon au-dessus. */
export function availableRarity(wanted: TcgRarity, present: ReadonlySet<TcgRarity>): TcgRarity | null {
  const rank = tcgRarityRank(wanted);
  for (let index = rank; index >= 0; index--) if (present.has(TCG_RARITIES[index])) return TCG_RARITIES[index];
  for (let index = rank + 1; index < TCG_RARITIES.length; index++) if (present.has(TCG_RARITIES[index])) return TCG_RARITIES[index];
  return null;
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
