import type { ArenaMatch, Seeded, SlotSource, Standing, StandingStatus, SwissPhase, Tiebreak } from './format.types';
import { rankStandings } from './ranking';

export const swissRoundCount = (phase: Pick<SwissPhase, 'wins'>) => 2 * phase.wins - 1;

const RECORD_DECIDED_SHAPES: readonly { entrants: number; wins: number }[] = [
  { entrants: 8, wins: 2 },
  { entrants: 8, wins: 3 },
  { entrants: 16, wins: 3 },
];

export function qualifiesByRecord(phase: Pick<SwissPhase, 'wins' | 'qualifiers'>, entrants: number): boolean {
  return phase.qualifiers * 2 === entrants && RECORD_DECIDED_SHAPES.some(shape => shape.entrants === entrants && shape.wins === phase.wins);
}

export const swissRecord = (standing: Pick<Standing, 'wins' | 'losses'>) => `${standing.wins}-${standing.losses}`;

export function swissStatus(standing: Pick<Standing, 'wins' | 'losses'>, target: number): StandingStatus {
  if (standing.wins >= target) return 'qualified';
  if (standing.losses >= target) return 'eliminated';
  return 'active';
}

type Pair = [Standing, Standing];

const REMATCH_COST = 100;
const SEARCH_BUDGET = 200_000;

function pairingCost([left, right]: Pair): number {
  return (left.opponents.includes(right.id) ? REMATCH_COST : 0) + Math.abs(left.wins - right.wins);
}

function cheapestPairing(players: readonly Standing[]): Pair[] {
  let best: Pair[] = [];
  let bestCost = Infinity;
  let budget = SEARCH_BUDGET;
  const search = (remaining: readonly Standing[], chosen: Pair[], cost: number) => {
    if (cost >= bestCost || (budget-- <= 0 && best.length > 0)) return;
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

function byeRecipient(ranked: readonly Standing[]): Standing {
  const fewest = Math.min(...ranked.map(standing => standing.byes));
  return [...ranked].reverse().find(standing => standing.byes === fewest)!;
}

function pooledPairing(active: readonly Standing[]): Pair[] {
  const pools: Standing[][] = [];
  for (const standing of active) {
    const pool = pools.find(candidate => swissRecord(candidate[0]) === swissRecord(standing));
    if (pool) pool.push(standing);
    else pools.push([standing]);
  }
  const pairs: Pair[] = [];
  let floater: Standing | null = null;
  for (const pool of pools) {
    const members: Standing[] = floater ? [floater, ...pool] : pool;
    floater = members.length % 2 === 1 ? members[members.length - 1] : null;
    pairs.push(...cheapestPairing(floater ? members.slice(0, -1) : members));
  }
  return pairs;
}

export interface SwissPairing {
  pairs: Pair[];
  bye: Standing | null;
}

export function swissPairings(standings: readonly Standing[], phase: Pick<SwissPhase, 'wins'>, round: number, tiebreaks: readonly Tiebreak[], matches: readonly ArenaMatch[]): SwissPairing {
  const ranked = rankStandings(
    standings.filter(standing => swissStatus(standing, phase.wins) === 'active'),
    tiebreaks,
    matches,
    standings,
  );
  const bye = ranked.length % 2 === 1 ? byeRecipient(ranked) : null;
  const active = bye ? ranked.filter(standing => standing !== bye) : ranked;
  return { pairs: round >= phase.wins ? cheapestPairing(active) : pooledPairing(active), bye };
}

function openingPairing(seeded: readonly Standing[]): SwissPairing {
  const bye = seeded.length % 2 === 1 ? seeded[seeded.length - 1] : null;
  const players = bye ? seeded.slice(0, -1) : seeded;
  const half = players.length / 2;
  return { pairs: players.slice(0, half).map((top, index): Pair => [top, players[index + half]]), bye };
}

export const swissMatchId = (round: number, slot: number) => `s${round}m${slot}`;

export interface SwissRoundInput {
  phaseIndex: number;
  phase: SwissPhase;
  round: number;
  firstStep: number;
  standings: readonly Standing[];
  tiebreaks: readonly Tiebreak[];
  matches: readonly ArenaMatch[];
  entry: ReadonlyMap<string, Seeded>;
}

export function swissRound({ phaseIndex, phase, round, firstStep, standings, tiebreaks, matches, entry }: SwissRoundInput): ArenaMatch[] {
  const { pairs, bye } = round === 0 ? openingPairing(standings) : swissPairings(standings, phase, round, tiebreaks, matches);
  const playedFrom = (standing: Standing): SlotSource | null => {
    const last = standing.lastMatch ?? entry.get(standing.id)?.lastMatch ?? null;
    return last ? { match: last, take: 'played' } : null;
  };
  const base = { phase: phaseIndex, stage: 'swiss' as const, round, step: firstStep + round, bestOf: phase.bestOf, games: [] };
  const played: ArenaMatch[] = pairs.map(([a, b], slot) => ({
    ...base,
    id: swissMatchId(round, slot),
    slot,
    pool: swissRecord(a) === swissRecord(b) ? swissRecord(a) : `${swissRecord(a)} · ${swissRecord(b)}`,
    a: a.id,
    b: b.id,
    from: [playedFrom(a), playedFrom(b)],
    wins: null,
    winner: null,
  }));
  if (!bye) return played;
  return [
    ...played,
    {
      ...base,
      id: swissMatchId(round, pairs.length),
      slot: pairs.length,
      pool: swissRecord(bye),
      a: bye.id,
      b: null,
      from: [playedFrom(bye), null],
      wins: null,
      winner: 'a',
      bye: true,
    },
  ];
}
