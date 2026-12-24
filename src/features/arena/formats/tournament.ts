import type { Stepwise } from '../stepwise';
import { decisiveFinal, isGrandFinalReset, loserId, semifinalMatches, winnerId } from './elimination';
import type { ArenaMatch, FormatConfig, GameSummary, Placements, Seeded, Side } from './format.types';
import {
  groupLabel,
  isElimination,
  isPhaseComplete,
  isPhaseStarted,
  nextSwissRound,
  phaseMatches,
  phaseQualifiers,
  planFormat,
  rankedPhase,
  roundName,
  roundsByStage,
  startPhase,
  type PhasePlan,
  type TournamentState,
} from './phases';
import { swissRoundCount } from './swiss';

export function drawFormat(format: FormatConfig, entrants: readonly string[]): ArenaMatch[] {
  const plans = planFormat(format, entrants.length);
  const seeded = entrants.map((id): Seeded => ({ id, lastMatch: null }));
  let matches = startPhase(plans[0], seeded, [], format);
  for (const plan of plans.slice(1)) {
    if (isElimination(plan.config.kind)) matches = startPhase(plan, [], matches, format);
  }
  return matches;
}

export function phaseEntrants(state: TournamentState, plans: readonly PhasePlan[], phase: number): Seeded[] {
  if (phase === 0) return state.entrants.map(id => ({ id, lastMatch: null }));
  const previous = plans[phase - 1];
  return phaseQualifiers(previous, phaseEntrants(state, plans, phase - 1), state.matches, state.format);
}

export function advancePhases(state: TournamentState): ArenaMatch[] {
  const plans = planFormat(state.format, state.entrants.length);
  let matches = [...state.matches];
  for (const plan of plans) {
    const current = { ...state, matches };
    if (!isPhaseStarted(plan, matches)) {
      if (plan.index === 0) break;
      const previous = plans[plan.index - 1];
      const previousEntrants = phaseEntrants(current, plans, plan.index - 1);
      if (!isPhaseComplete(previous, previousEntrants, matches)) break;
      matches = startPhase(plan, phaseEntrants(current, plans, plan.index), matches, state.format);
      continue;
    }
    matches = nextSwissRound(plan, phaseEntrants(current, plans, plan.index), matches, state.format);
  }
  return matches;
}

export function propagate(matches: readonly ArenaMatch[]): ArenaMatch[] {
  const byId = new Map(matches.map(match => [match.id, match]));
  return matches.map(match => {
    const fill = (current: string | null, index: 0 | 1): string | null => {
      const source = match.from[index];
      const feeder = source && byId.get(source.match);
      if (current || !source || !feeder) return current;
      if (source.take === 'winner') return winnerId(feeder);
      if (source.take === 'loser') return loserId(feeder);
      return current;
    };
    const a = fill(match.a, 0);
    const b = fill(match.b, 1);
    return a === match.a && b === match.b ? match : { ...match, a, b };
  });
}

function fillGrandFinalReset(matches: readonly ArenaMatch[]): ArenaMatch[] {
  const grandFinal = matches.find(match => match.stage === 'final' && match.round === 0);
  if (grandFinal?.winner !== 'b') return [...matches];
  return matches.map(match => (isGrandFinalReset(match) && !match.a ? { ...match, a: grandFinal.a, b: grandFinal.b } : match));
}

export interface SeriesResult<Replay> {
  wins: [number, number];
  winner: Side;
  games: GameSummary[];
  replays: Replay[];
}

export interface PlayedReplay<Replay> {
  matchId: string;
  replay: Replay;
}

export type PlaySeries<Replay> = (match: ArenaMatch & { a: string; b: string }) => Stepwise<SeriesResult<Replay>>;

export function* resolvingStep<Replay>(state: TournamentState, step: number, play: PlaySeries<Replay>): Stepwise<{ matches: ArenaMatch[]; played: PlayedReplay<Replay>[] }> {
  const entrants = new Set(state.entrants);
  const played: PlayedReplay<Replay>[] = [];
  const resolved: ArenaMatch[] = [];
  for (const match of state.matches) {
    if (match.step !== step || match.winner || match.skipped) {
      resolved.push(match);
      continue;
    }
    if (isGrandFinalReset(match) && !match.a) {
      resolved.push({ ...match, skipped: true });
      continue;
    }
    if (!match.a || !match.b || !entrants.has(match.a) || !entrants.has(match.b)) throw new Error(`Match ${match.id} incomplet`);
    const series = yield* play(match as ArenaMatch & { a: string; b: string });
    for (const replay of series.replays) played.push({ matchId: match.id, replay });
    resolved.push({ ...match, wins: series.wins, winner: series.winner, games: series.games });
  }
  const matches = advancePhases({ ...state, matches: fillGrandFinalReset(propagate(resolved)) });
  return { matches, played };
}

export function stepCount(state: Pick<TournamentState, 'format' | 'entrants'>): number {
  const plans = planFormat(state.format, state.entrants.length);
  return plans.reduce((total, plan) => total + plan.steps, 0);
}

export function stepNames(state: Pick<TournamentState, 'format' | 'entrants'>): string[] {
  return planFormat(state.format, state.entrants.length).flatMap(plan => plan.stepNames);
}

export function matchRoundName(state: TournamentState, match: Pick<ArenaMatch, 'phase' | 'stage' | 'round' | 'group'>): string {
  const config = state.format.phases[match.phase];
  if (match.stage === 'swiss' && config.kind === 'swiss') return roundName('swiss', 'swiss', match.round, swissRoundCount(config));
  if (match.stage === 'group') return `Groupe ${groupLabel(match.group ?? 0)} · journée ${match.round + 1}`;
  const total = roundsByStage(phaseMatches(state.matches, match.phase)).get(match.stage) ?? 1;
  return roundName(config.kind, match.stage, match.round, total);
}

export function matchCode(match: Pick<ArenaMatch, 'stage' | 'round' | 'slot' | 'group'>): string {
  if (match.stage === 'final') return match.round === 0 ? 'GF' : 'Reset';
  if (match.stage === 'group') return `${groupLabel(match.group ?? 0)}${match.round + 1}.${match.slot + 1}`;
  const prefix = { swiss: 'S', league: 'J', upper: 'U', lower: 'L' }[match.stage];
  return `${prefix}${match.round + 1}.${match.slot + 1}`;
}

export function placements(state: TournamentState): Placements {
  const plans = planFormat(state.format, state.entrants.length);
  const last = plans[plans.length - 1];
  const own = phaseMatches(state.matches, last.index);
  if (isElimination(last.config.kind)) {
    const final = decisiveFinal(own);
    return {
      champion: final ? winnerId(final) : null,
      finalist: final ? loserId(final) : null,
      semifinalists: semifinalMatches(own)
        .map(loserId)
        .filter((id): id is string => id !== null),
    };
  }
  const entrants = phaseEntrants(state, plans, last.index);
  if (!isPhaseComplete(last, entrants, state.matches)) return { champion: null, finalist: null, semifinalists: [] };
  const ranked = rankedPhase(last, entrants, state.matches, state.format).map(standing => standing.id);
  return { champion: ranked[0] ?? null, finalist: ranked[1] ?? null, semifinalists: ranked.slice(2, 4) };
}

export function decidingMatches(state: TournamentState): ArenaMatch[] {
  const plans = planFormat(state.format, state.entrants.length);
  const last = plans[plans.length - 1];
  const own = phaseMatches(state.matches, last.index);
  if (isElimination(last.config.kind)) {
    const final = decisiveFinal(own);
    if (!final) return [];
    const grandFinal = isGrandFinalReset(final) ? own.find(match => match.stage === 'final' && match.round === 0) : undefined;
    return grandFinal ? [grandFinal, final] : [final];
  }
  if (own.length === 0) return [];
  const lastRound = Math.max(...own.map(match => match.round));
  return own.filter(match => match.round === lastRound && !match.bye);
}

export function podiumMatches(state: TournamentState): { third: ArenaMatch | null; fourth: ArenaMatch | null } {
  const plans = planFormat(state.format, state.entrants.length);
  const last = plans[plans.length - 1];
  if (!isElimination(last.config.kind)) return { third: null, fourth: null };
  const [third, fourth] = semifinalMatches(phaseMatches(state.matches, last.index));
  return { third: third ?? null, fourth: fourth ?? null };
}
