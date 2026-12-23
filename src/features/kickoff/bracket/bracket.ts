import type { KickoffCar, KickoffGameReplay, KickoffGameSummary, KickoffSide, KickoffStage, KickoffStats } from '../kickoff.types';

export interface KickoffEntrant {
  id: string;
  name: string;
  isBot: boolean;
  stats: KickoffStats;
  car: KickoffCar;
}

export interface KickoffSlotSource {
  match: string;
  take: 'winner' | 'loser' | 'played';
}

export type KickoffSlotSources = [KickoffSlotSource | null, KickoffSlotSource | null];

export interface KickoffMatch {
  id: string;
  stage: KickoffStage;
  round: number;
  slot: number;
  step: number;
  bestOf: number;
  pool?: string;
  a: string | null;
  b: string | null;
  from: KickoffSlotSources;
  wins: [number, number] | null;
  winner: KickoffSide | null;
  games: KickoffGameSummary[];
  skipped?: boolean;
}

export interface PlayedGame {
  matchId: string;
  replay: KickoffGameReplay;
}

export const GRAND_FINAL_ID = 'gf';
export const GRAND_FINAL_RESET_ID = 'gf-reset';

export function matchId(stage: KickoffStage, round: number, slot: number): string {
  if (stage === 'final') return round === 0 ? GRAND_FINAL_ID : GRAND_FINAL_RESET_ID;
  return `${stage[0]}${round}m${slot}`;
}

export const legacyMatchId = (round: number, slot: number) => `r${round}m${slot}`;

export function sideIndex(side: KickoffSide): 0 | 1 {
  return side === 'a' ? 0 : 1;
}

export function sourceOf(match: Pick<KickoffMatch, 'from'>, side: KickoffSide): KickoffSlotSource | null {
  return match.from[sideIndex(side)];
}

export function winnerOf(match: KickoffMatch): string | null {
  if (!match.winner) return null;
  return match.winner === 'a' ? match.a : match.b;
}

export function loserOf(match: KickoffMatch): string | null {
  if (!match.winner) return null;
  return match.winner === 'a' ? match.b : match.a;
}

export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap(seed => [seed, next - seed]);
  }
  return order;
}

export function isGrandFinalReset(match: Pick<KickoffMatch, 'stage' | 'round'>): boolean {
  return match.stage === 'final' && match.round === 1;
}

export function decisiveFinal(matches: readonly KickoffMatch[]): KickoffMatch | undefined {
  const reset = matches.find(isGrandFinalReset);
  if (reset?.winner || reset?.a) return reset;
  const grandFinal = matches.find(match => match.stage === 'final' && match.round === 0);
  if (grandFinal) return grandFinal;
  const upper = matches.filter(match => match.stage === 'upper');
  const lastRound = Math.max(...upper.map(match => match.round));
  return upper.find(match => match.round === lastRound);
}

export function semifinalMatches(matches: readonly KickoffMatch[]): KickoffMatch[] {
  const lower = matches.filter(match => match.stage === 'lower');
  if (lower.length > 0) {
    const last = Math.max(...lower.map(match => match.round));
    return lower.filter(match => match.round >= last - 1).sort((left, right) => right.round - left.round);
  }
  const upper = matches.filter(match => match.stage === 'upper');
  const lastRound = Math.max(...upper.map(match => match.round));
  return upper.filter(match => match.round === lastRound - 1);
}

export interface KickoffPlacements {
  champion: string | null;
  finalist: string | null;
  semifinalists: string[];
}

export function placements(matches: readonly KickoffMatch[]): KickoffPlacements {
  const final = decisiveFinal(matches);
  return {
    champion: final ? winnerOf(final) : null,
    finalist: final ? loserOf(final) : null,
    semifinalists: semifinalMatches(matches)
      .map(loserOf)
      .filter((id): id is string => id !== null),
  };
}

type StoredMatch = Omit<KickoffMatch, 'stage' | 'step' | 'from'> & Partial<Pick<KickoffMatch, 'stage' | 'step' | 'from'>>;

export function withLegacyDefaults(match: StoredMatch): KickoffMatch {
  if (match.stage && match.from && match.step !== undefined) return match as KickoffMatch;
  const feeder = (offset: number): KickoffSlotSource => ({ match: legacyMatchId(match.round - 1, match.slot * 2 + offset), take: 'winner' });
  return { ...match, stage: 'upper', step: match.round, from: match.round === 0 ? [null, null] : [feeder(0), feeder(1)] };
}
