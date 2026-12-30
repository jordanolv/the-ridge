import { createHash } from 'node:crypto';
import type { TcgRarity } from '../tcg.types';

export interface TcgFragmentGain {
  fragments: number;
  boosters: number;
}

export interface TcgRecyclePlan {
  cards: number;
  fragments: number;
  spares: Map<string, number>;
}

export const tcgWeeklyReceipt = (weekKey: string) => `tcg-weekly:${weekKey}`;

export const voiceFragments = (activeSeconds: number, perHour: number) => Math.max(0, Math.floor((activeSeconds / 3600) * perHour));

export function fragmentGain(before: number, amount: number, perBooster: number): TcgFragmentGain {
  const total = before + amount;
  return { fragments: total % perBooster, boosters: Math.floor(total / perBooster) };
}

export function planRecycle(
  owned: readonly { cardId: string; count: number }[],
  rarityOf: (cardId: string) => TcgRarity | undefined,
  reserved: ReadonlyMap<string, number>,
  values: Record<TcgRarity, number>,
  only: ReadonlySet<string> | null = null,
): TcgRecyclePlan {
  const plan: TcgRecyclePlan = { cards: 0, fragments: 0, spares: new Map() };
  for (const { cardId, count } of owned) {
    if (only && !only.has(cardId)) continue;
    const rarity = rarityOf(cardId);
    if (!rarity) continue;
    const spare = Math.max(0, count - 1 - (reserved.get(cardId) ?? 0));
    if (spare === 0) continue;
    plan.spares.set(cardId, spare);
    plan.cards += spare;
    plan.fragments += spare * values[rarity];
  }
  return plan;
}

/** Tirage reproductible dans [0, 1) : le même reçu donne toujours le même résultat. */
export const receiptFraction = (receipt: string): number =>
  createHash('sha256').update(receipt).digest().readUInt32BE(0) / 2 ** 32;
