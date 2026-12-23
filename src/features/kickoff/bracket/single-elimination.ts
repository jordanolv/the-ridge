import { createRng, hashSeed, shuffled } from '../engine/rng';
import { legacyMatchId, seedOrder, withLegacyDefaults, type KickoffEntrant, type KickoffMatch } from './bracket';
import { makeBots } from './bots';

export function drawSingleElimination(editionId: string, humans: readonly KickoffEntrant[], size: number): { entrants: KickoffEntrant[]; matches: KickoffMatch[] } {
  if (humans.length > size) throw new Error(`${humans.length} inscrits pour un tableau de ${size}`);
  const rng = createRng(hashSeed(editionId, 'draw'));
  const entrants = [...shuffled(humans, rng), ...makeBots(size - humans.length, rng)];
  const order = seedOrder(size);
  const rounds = Math.log2(size);
  const matches: KickoffMatch[] = [];
  for (let round = 0; round < rounds; round++) {
    for (let slot = 0; slot < size / 2 ** (round + 1); slot++) {
      const seeded = (index: number) => (round === 0 ? entrants[order[slot * 2 + index] - 1].id : null);
      matches.push(
        withLegacyDefaults({
          id: legacyMatchId(round, slot),
          round,
          slot,
          bestOf: round === rounds - 1 ? 5 : 3,
          a: seeded(0),
          b: seeded(1),
          wins: null,
          winner: null,
          games: [],
        }),
      );
    }
  }
  return { entrants, matches };
}
