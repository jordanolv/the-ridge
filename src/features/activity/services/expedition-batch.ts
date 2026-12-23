import type { ExpeditionBatchSummary } from '../activity.types';

interface DrawnCard {
  rarity: string;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

const RARITY_RANK: readonly string[] = ['common', 'rare', 'epic', 'legendary'];

export const rarityRank = (rarity: string) => RARITY_RANK.indexOf(rarity);

const highlightScore = (card: DrawnCard) => (card.isDuplicate ? 0 : RARITY_RANK.length) + rarityRank(card.rarity);

/** Une nouvelle montagne passe toujours devant un doublon, même plus rare ; à égalité, le premier tiré. */
export function batchHighlight<T extends DrawnCard>(cards: readonly T[]): T | undefined {
  return cards.reduce<T | undefined>((best, card) => (!best || highlightScore(card) > highlightScore(best) ? card : best), undefined);
}

export function summarizeBatch(cards: readonly DrawnCard[]): ExpeditionBatchSummary {
  const discoveries = cards.filter(card => !card.isDuplicate).length;
  return {
    count: cards.length,
    discoveries,
    duplicates: cards.length - discoveries,
    fragmentsGained: cards.reduce((sum, card) => sum + card.fragmentsGained, 0),
    expeditionsAwarded: cards.reduce((sum, card) => sum + card.expeditionsAwarded, 0),
  };
}
