import type { KickoffStage } from '../kickoff.types';
import { matchId, seedOrder, type KickoffMatch, type KickoffSlotSource, type KickoffSlotSources } from './bracket';

const winnerFrom = (match: string): KickoffSlotSource => ({ match, take: 'winner' });
const loserFrom = (match: string): KickoffSlotSource => ({ match, take: 'loser' });

function inPairs<T>(items: readonly T[]): [T, T][] {
  return Array.from({ length: items.length / 2 }, (_, index) => [items[index * 2], items[index * 2 + 1]]);
}

export function buildPlayoffs(qualifiers: number, bestOf: number, grandFinalReset: boolean, firstStep: number): KickoffMatch[] {
  const depth = Math.log2(qualifiers);
  const matches: KickoffMatch[] = [];
  const steps = new Map<string, number>();

  const add = (stage: KickoffStage, round: number, slot: number, from: KickoffSlotSources): string => {
    const id = matchId(stage, round, slot);
    const step = Math.max(-1, ...from.flatMap(source => (source ? [steps.get(source.match)!] : []))) + 1;
    steps.set(id, step);
    matches.push({ id, stage, round, slot, step: firstStep + step, bestOf, a: null, b: null, from, wins: null, winner: null, games: [] });
    return id;
  };

  const upper: string[][] = [];
  for (let round = 0; round < depth; round++) {
    const count = qualifiers / 2 ** (round + 1);
    upper.push(
      Array.from({ length: count }, (_, slot) =>
        add('upper', round, slot, round === 0 ? [null, null] : [winnerFrom(upper[round - 1][slot * 2]), winnerFrom(upper[round - 1][slot * 2 + 1])]),
      ),
    );
  }

  const lower: string[][] = [];
  const lowerRounds = 2 * (depth - 1);
  for (let round = 0; round < lowerRounds; round++) {
    let sources: KickoffSlotSources[];
    if (round === 0) {
      sources = inPairs(upper[0].map(loserFrom));
    } else if (round % 2 === 1) {
      const dropped = upper[(round + 1) / 2].map(loserFrom).reverse();
      sources = lower[round - 1].map((id, index) => [dropped[index], winnerFrom(id)]);
    } else {
      sources = inPairs(lower[round - 1].map(winnerFrom));
    }
    lower.push(sources.map((from, slot) => add('lower', round, slot, from)));
  }

  const grandFinal = add('final', 0, 0, [winnerFrom(upper[depth - 1][0]), winnerFrom(lower[lowerRounds - 1][0])]);
  if (grandFinalReset) add('final', 1, 0, [{ match: grandFinal, take: 'played' }, { match: grandFinal, take: 'played' }]);
  return matches;
}

export function seedPlayoffs(matches: readonly KickoffMatch[], ranked: readonly { id: string; lastMatch: string | null }[]): KickoffMatch[] {
  const order = seedOrder(ranked.length);
  return matches.map(match => {
    if (match.stage !== 'upper' || match.round !== 0) return match;
    const a = ranked[order[match.slot * 2] - 1];
    const b = ranked[order[match.slot * 2 + 1] - 1];
    const played = (lastMatch: string | null): KickoffSlotSource | null => (lastMatch ? { match: lastMatch, take: 'played' } : null);
    return { ...match, a: a.id, b: b.id, from: [played(a.lastMatch), played(b.lastMatch)] };
  });
}
