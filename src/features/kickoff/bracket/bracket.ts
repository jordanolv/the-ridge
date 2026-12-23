import { ENGINE_VERSION, simulateSeries } from '../engine/match-engine';
import { createRng, hashSeed, shuffled } from '../engine/rng';
import { bestOfFor, roundCount } from '../kickoff.rules';
import type { KickoffBracketSize, KickoffCar, KickoffGameReplay, KickoffGameSummary, KickoffSide, KickoffStats } from '../kickoff.types';
import { makeBots } from './bots';

export interface KickoffEntrant {
  id: string;
  name: string;
  isBot: boolean;
  stats: KickoffStats;
  car: KickoffCar;
}

export interface KickoffMatch {
  id: string;
  round: number;
  slot: number;
  bestOf: number;
  a: string | null;
  b: string | null;
  wins: [number, number] | null;
  winner: KickoffSide | null;
  games: KickoffGameSummary[];
}

export interface KickoffBracket {
  entrants: KickoffEntrant[];
  matches: KickoffMatch[];
}

export const matchId = (round: number, slot: number) => `r${round}m${slot}`;

export function feederOf(match: Pick<KickoffMatch, 'round' | 'slot'>, side: KickoffSide): string | null {
  if (match.round === 0) return null;
  return matchId(match.round - 1, match.slot * 2 + (side === 'a' ? 0 : 1));
}

export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap(seed => [seed, next - seed]);
  }
  return order;
}

export function drawBracket(editionId: string, humans: readonly KickoffEntrant[], size: KickoffBracketSize): KickoffBracket {
  if (humans.length > size) throw new Error(`${humans.length} inscrits pour un tableau de ${size}`);
  const rng = createRng(hashSeed(editionId, 'draw'));
  const seeded = [...shuffled(humans, rng), ...makeBots(size - humans.length, rng)];
  const order = seedOrder(size);
  const rounds = roundCount(size);
  const matches: KickoffMatch[] = [];

  for (let round = 0; round < rounds; round++) {
    const count = size / 2 ** (round + 1);
    for (let slot = 0; slot < count; slot++) {
      const first = round === 0 ? seeded[order[slot * 2] - 1].id : null;
      const second = round === 0 ? seeded[order[slot * 2 + 1] - 1].id : null;
      matches.push({ id: matchId(round, slot), round, slot, bestOf: bestOfFor(round, rounds), a: first, b: second, wins: null, winner: null, games: [] });
    }
  }
  return { entrants: seeded, matches };
}

export function winnerOf(match: KickoffMatch): string | null {
  if (!match.winner) return null;
  return match.winner === 'a' ? match.a : match.b;
}

export function loserOf(match: KickoffMatch): string | null {
  if (!match.winner) return null;
  return match.winner === 'a' ? match.b : match.a;
}

export interface PlayedGame {
  matchId: string;
  replay: KickoffGameReplay;
}

export function resolveRound(editionId: string, bracket: KickoffBracket, round: number, engineVersion = ENGINE_VERSION): { bracket: KickoffBracket; played: PlayedGame[] } {
  const entrants = new Map(bracket.entrants.map(entrant => [entrant.id, entrant]));
  const played: PlayedGame[] = [];
  const resolved = bracket.matches.map(match => {
    if (match.round !== round || match.winner) return match;
    const a = match.a ? entrants.get(match.a) : undefined;
    const b = match.b ? entrants.get(match.b) : undefined;
    if (!a || !b) throw new Error(`Match ${match.id} incomplet`);
    const series = simulateSeries(hashSeed(editionId, match.id), match.bestOf, a, b, engineVersion);
    for (const replay of series.games) played.push({ matchId: match.id, replay });
    return {
      ...match,
      wins: series.wins,
      winner: series.winner,
      games: series.games.map(game => ({ index: game.index, score: game.score, overtime: game.overtime })),
    };
  });

  const byId = new Map(resolved.map(match => [match.id, match]));
  const advanced = resolved.map(match => {
    if (match.round !== round + 1) return match;
    return {
      ...match,
      a: winnerOf(byId.get(feederOf(match, 'a')!)!),
      b: winnerOf(byId.get(feederOf(match, 'b')!)!),
    };
  });
  return { bracket: { ...bracket, matches: advanced }, played };
}

export interface KickoffPlacements {
  champion: string | null;
  finalist: string | null;
  semifinalists: string[];
}

export function placements(matches: readonly KickoffMatch[]): KickoffPlacements {
  const lastRound = Math.max(...matches.map(match => match.round));
  const final = matches.find(match => match.round === lastRound);
  const semis = matches.filter(match => match.round === lastRound - 1);
  return {
    champion: final ? winnerOf(final) : null,
    finalist: final ? loserOf(final) : null,
    semifinalists: semis.map(loserOf).filter((id): id is string => id !== null),
  };
}
