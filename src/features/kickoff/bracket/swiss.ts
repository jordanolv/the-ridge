import type { KickoffStandingStatus } from '../kickoff.types';
import { matchId, type KickoffEntrant, type KickoffMatch } from './bracket';

export const SWISS_ROUNDS = 5;
export const SWISS_TARGET = 3;

export interface SwissStanding {
  id: string;
  seed: number;
  wins: number;
  losses: number;
  gameDiff: number;
  opponents: Set<string>;
  lastMatch: string | null;
}

export const swissRecord = (standing: Pick<SwissStanding, 'wins' | 'losses'>) => `${standing.wins}-${standing.losses}`;

export function swissStatus(standing: Pick<SwissStanding, 'wins' | 'losses'>): KickoffStandingStatus {
  if (standing.wins >= SWISS_TARGET) return 'qualified';
  if (standing.losses >= SWISS_TARGET) return 'eliminated';
  return 'active';
}

export function swissStandings(entrants: readonly KickoffEntrant[], matches: readonly KickoffMatch[], counted: (match: KickoffMatch) => boolean = () => true): SwissStanding[] {
  const standings = new Map(
    entrants.map((entrant, seed): [string, SwissStanding] => [entrant.id, { id: entrant.id, seed, wins: 0, losses: 0, gameDiff: 0, opponents: new Set(), lastMatch: null }]),
  );
  const played = matches.filter(match => match.stage === 'swiss' && match.winner && match.a && match.b && counted(match)).sort((left, right) => left.round - right.round);
  for (const match of played) {
    const [gamesA, gamesB] = match.wins!;
    const sides = [
      { standing: standings.get(match.a!)!, opponent: match.b!, won: match.winner === 'a', diff: gamesA - gamesB },
      { standing: standings.get(match.b!)!, opponent: match.a!, won: match.winner === 'b', diff: gamesB - gamesA },
    ];
    for (const { standing, opponent, won, diff } of sides) {
      if (won) standing.wins += 1;
      else standing.losses += 1;
      standing.gameDiff += diff;
      standing.opponents.add(opponent);
      standing.lastMatch = match.id;
    }
  }
  return [...standings.values()];
}

export function rankSwiss(standings: readonly SwissStanding[]): SwissStanding[] {
  return [...standings].sort(
    (left, right) => right.wins - left.wins || left.losses - right.losses || right.gameDiff - left.gameDiff || left.seed - right.seed,
  );
}

type Pair = [SwissStanding, SwissStanding];

const REMATCH_COST = 100;
const OPEN_PAIRING_ROUND = 3;

function pairingCost([left, right]: Pair): number {
  return (left.opponents.has(right.id) ? REMATCH_COST : 0) + Math.abs(left.wins - right.wins);
}

function cheapestPairing(players: readonly SwissStanding[]): Pair[] {
  let best: Pair[] = [];
  let bestCost = Infinity;
  const search = (remaining: readonly SwissStanding[], chosen: Pair[], cost: number) => {
    if (cost >= bestCost) return;
    if (remaining.length === 0) {
      best = chosen;
      bestCost = cost;
      return;
    }
    const [first, ...rest] = remaining;
    for (let index = rest.length - 1; index >= 0; index--) {
      const pair: Pair = [first, rest[index]];
      search(
        rest.filter((_, other) => other !== index),
        [...chosen, pair],
        cost + pairingCost(pair),
      );
    }
  };
  search(players, [], 0);
  return best;
}

export function swissPairings(standings: readonly SwissStanding[], round: number): Pair[] {
  const active = rankSwiss(standings.filter(standing => swissStatus(standing) === 'active'));
  if (active.length % 2 === 1) throw new Error(`Swiss : ${active.length} pilotes en lice, appariement impossible`);
  if (round >= OPEN_PAIRING_ROUND) return cheapestPairing(active);
  const pools = new Map<string, SwissStanding[]>();
  for (const standing of active) pools.set(swissRecord(standing), [...(pools.get(swissRecord(standing)) ?? []), standing]);
  return [...pools.values()].flatMap(pool => {
    if (pool.length % 2 === 1) throw new Error(`Swiss : groupe ${swissRecord(pool[0])} impair`);
    return cheapestPairing(pool);
  });
}

export function swissRound(round: number, standings: readonly SwissStanding[], bestOf: number): KickoffMatch[] {
  const pairs: Pair[] =
    round === 0
      ? standings.slice(0, standings.length / 2).map((top, index) => [top, standings[index + standings.length / 2]])
      : swissPairings(standings, round);
  return pairs.map(([a, b], slot) => ({
    id: matchId('swiss', round, slot),
    stage: 'swiss',
    round,
    slot,
    step: round,
    bestOf,
    pool: swissRecord(a) === swissRecord(b) ? swissRecord(a) : `${swissRecord(a)} · ${swissRecord(b)}`,
    a: a.id,
    b: b.id,
    from: round === 0 ? [null, null] : [{ match: a.lastMatch!, take: 'played' }, { match: b.lastMatch!, take: 'played' }],
    wins: null,
    winner: null,
    games: [],
  }));
}
