import { buildElimination, seedElimination } from './elimination';
import type { ArenaMatch, FormatConfig, GroupsPhase, LeaguePhase, PhaseConfig, PhaseKind, Seeded, SlotSource, Stage, Standing } from './format.types';
import { isPlayed, rankStandings, standingsOf } from './ranking';
import { roundRobin, roundRobinRounds, snakeGroups } from './round-robin';
import { swissRound, swissRoundCount, swissStatus } from './swiss';

export interface PhasePlan {
  index: number;
  config: PhaseConfig;
  entrants: number;
  advancing: number;
  firstStep: number;
  steps: number;
  stepNames: string[];
}

export interface TournamentState {
  format: FormatConfig;
  entrants: readonly string[];
  matches: readonly ArenaMatch[];
}

export const isElimination = (kind: PhaseKind) => kind === 'single-elimination' || kind === 'double-elimination';

export const groupLabel = (group: number) => String.fromCharCode(65 + group);

export function groupSizes(entrants: number, groups: number): number[] {
  return snakeGroups(
    Array.from({ length: entrants }, (_, index) => index),
    groups,
  ).map(group => group.length);
}

const UPPER_NAMES = ['Finale upper', 'Demies upper', 'Quarts upper', 'Huitièmes upper'];
const SINGLE_NAMES = ['Finale', 'Demi-finales', 'Quarts de finale', 'Huitièmes de finale', 'Seizièmes de finale'];

export function roundName(kind: PhaseKind, stage: Stage, round: number, roundsInStage: number): string {
  const remaining = roundsInStage - round - 1;
  if (stage === 'swiss') return `Swiss · tour ${round + 1}`;
  if (stage === 'group') return `Groupes · journée ${round + 1}`;
  if (stage === 'league') return `Ligue · journée ${round + 1}`;
  if (stage === 'upper') return (kind === 'single-elimination' ? SINGLE_NAMES : UPPER_NAMES)[remaining] ?? `Upper · tour ${round + 1}`;
  if (stage === 'lower') return remaining === 0 ? 'Finale lower' : `Lower · tour ${round + 1}`;
  return round === 0 ? 'Grande finale' : 'Reset éventuel';
}

export function roundsByStage(matches: readonly ArenaMatch[]): Map<Stage, number> {
  const counts = new Map<Stage, number>();
  for (const match of matches) counts.set(match.stage, Math.max(counts.get(match.stage) ?? 0, match.round + 1));
  return counts;
}

function eliminationStepNames(kind: PhaseKind, skeleton: readonly ArenaMatch[], firstStep: number, steps: number): string[] {
  const rounds = roundsByStage(skeleton);
  return Array.from({ length: steps }, (_, step) => {
    const names = skeleton.filter(match => match.step === firstStep + step).map(match => roundName(kind, match.stage, match.round, rounds.get(match.stage) ?? 1));
    return [...new Set(names)].join(' + ') || `Passage ${firstStep + step + 1}`;
  });
}

function rankingSteps(config: PhaseConfig, entrants: number): number {
  if (config.kind === 'swiss') return swissRoundCount(config);
  if (config.kind === 'league') return roundRobinRounds(entrants, config.legs);
  if (config.kind === 'groups') return Math.max(...groupSizes(entrants, config.groups).map(size => roundRobinRounds(size, config.legs)));
  return 0;
}

function advancingFrom(config: PhaseConfig, entrants: number, last: boolean): number {
  if (last) return entrants;
  if (config.kind === 'groups') return config.groups * config.qualifiersPerGroup;
  if (config.kind === 'swiss' || config.kind === 'league') return config.qualifiers;
  return 1;
}

export function podiumSize({ format, size }: { format: FormatConfig; size: number }): number {
  const finalists = format.phases.reduce((entrants, phase, index) => advancingFrom(phase, entrants, index === format.phases.length - 1), size);
  return Math.min(4, finalists);
}

export function planFormat(format: FormatConfig, size: number): PhasePlan[] {
  const plans: PhasePlan[] = [];
  let entrants = size;
  let firstStep = 0;
  format.phases.forEach((config, index) => {
    const last = index === format.phases.length - 1;
    let steps: number;
    let stepNames: string[];
    if (config.kind === 'single-elimination' || config.kind === 'double-elimination') {
      const skeleton = buildElimination({ phaseIndex: index, phase: config, entrants, firstStep });
      steps = Math.max(...skeleton.map(match => match.step)) + 1 - firstStep;
      stepNames = eliminationStepNames(config.kind, skeleton, firstStep, steps);
    } else {
      steps = rankingSteps(config, entrants);
      stepNames = Array.from({ length: steps }, (_, round) => roundName(config.kind, config.kind === 'groups' ? 'group' : config.kind, round, steps));
    }
    const advancing = advancingFrom(config, entrants, last);
    plans.push({ index, config, entrants, advancing, firstStep, steps, stepNames });
    entrants = advancing;
    firstStep += steps;
  });
  return plans;
}

export const plannedStepCount = (plans: readonly PhasePlan[]) => plans.reduce((total, plan) => total + plan.steps, 0);

export const phaseMatches = (matches: readonly ArenaMatch[], phase: number) => matches.filter(match => match.phase === phase);

const playedSource = (lastMatch: string | null): SlotSource | null => (lastMatch ? { match: lastMatch, take: 'played' } : null);

function roundRobinMatches(plan: PhasePlan, config: GroupsPhase | LeaguePhase, members: readonly Seeded[], group: number | null): ArenaMatch[] {
  const entered = new Set<string>();
  const firstMatchFrom = (entrant: Seeded): SlotSource | null => {
    if (entered.has(entrant.id)) return null;
    entered.add(entrant.id);
    return playedSource(entrant.lastMatch);
  };
  const stage: Stage = group === null ? 'league' : 'group';
  return roundRobin(members.length, config.legs).flatMap((pairs, round) =>
    pairs.map(([home, away], slot): ArenaMatch => ({
      id: group === null ? `lg${round}m${slot}` : `g${group}r${round}m${slot}`,
      phase: plan.index,
      stage,
      round,
      slot,
      step: plan.firstStep + round,
      bestOf: config.bestOf,
      ...(group === null ? {} : { group, pool: groupLabel(group) }),
      a: members[home].id,
      b: members[away].id,
      from: [firstMatchFrom(members[home]), firstMatchFrom(members[away])],
      wins: null,
      winner: null,
      games: [],
    })),
  );
}

export function groupMembers(entrants: readonly Seeded[], groups: number): Seeded[][] {
  return snakeGroups(entrants, groups);
}

export function startPhase(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[], format: FormatConfig): ArenaMatch[] {
  const { config } = plan;
  if (config.kind === 'single-elimination' || config.kind === 'double-elimination') {
    const skeleton = matches.some(match => match.phase === plan.index) ? matches : [...matches, ...buildElimination({ phaseIndex: plan.index, phase: config, entrants: plan.entrants, firstStep: plan.firstStep })];
    return seedElimination(skeleton, plan.index, entrants);
  }
  if (config.kind === 'swiss') {
    const entry = new Map(entrants.map(entrant => [entrant.id, entrant]));
    const standings = standingsOf(
      entrants.map(entrant => entrant.id),
      [],
    );
    return [...matches, ...swissRound({ phaseIndex: plan.index, phase: config, round: 0, firstStep: plan.firstStep, standings, tiebreaks: format.tiebreaks, matches: [], entry })];
  }
  if (config.kind === 'league') return [...matches, ...roundRobinMatches(plan, config, entrants, null)];
  return [...matches, ...groupMembers(entrants, config.groups).flatMap((members, group) => roundRobinMatches(plan, config, members, group))];
}

export function isPhaseStarted(plan: PhasePlan, matches: readonly ArenaMatch[]): boolean {
  const own = phaseMatches(matches, plan.index);
  if (isElimination(plan.config.kind)) return own.some(match => match.a !== null || match.b !== null);
  return own.length > 0;
}

const isSettled = (match: ArenaMatch) => Boolean(match.winner || match.skipped);

export function isPhaseComplete(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[]): boolean {
  const own = phaseMatches(matches, plan.index);
  if (own.length === 0 || !own.every(isSettled)) return false;
  const { config } = plan;
  if (config.kind !== 'swiss') return true;
  const rounds = Math.max(...own.map(match => match.round)) + 1;
  if (rounds >= swissRoundCount(config)) return true;
  const standings = standingsOf(
    entrants.map(entrant => entrant.id),
    own,
  );
  return standings.every(standing => swissStatus(standing, config.wins) !== 'active');
}

export function nextSwissRound(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[], format: FormatConfig): ArenaMatch[] {
  const { config } = plan;
  if (config.kind !== 'swiss') return [...matches];
  const own = phaseMatches(matches, plan.index);
  if (own.length === 0 || !own.every(isSettled) || isPhaseComplete(plan, entrants, matches)) return [...matches];
  const round = Math.max(...own.map(match => match.round)) + 1;
  const standings = standingsOf(
    entrants.map(entrant => entrant.id),
    own,
  );
  const entry = new Map(entrants.map(entrant => [entrant.id, entrant]));
  return [...matches, ...swissRound({ phaseIndex: plan.index, phase: config, round, firstStep: plan.firstStep, standings, tiebreaks: format.tiebreaks, matches: own, entry })];
}

export function phaseStandings(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[], counted?: (match: ArenaMatch) => boolean): Standing[] {
  return standingsOf(
    entrants.map(entrant => entrant.id),
    phaseMatches(matches, plan.index),
    counted,
  );
}

function withEntryMatch(standing: Standing, entry: ReadonlyMap<string, Seeded>): Seeded {
  return { id: standing.id, lastMatch: standing.lastMatch ?? entry.get(standing.id)?.lastMatch ?? null };
}

export function rankedPhase(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[], format: FormatConfig): Standing[] {
  const own = phaseMatches(matches, plan.index);
  const standings = standingsOf(
    entrants.map(entrant => entrant.id),
    own,
  );
  return rankStandings(standings, format.tiebreaks, own.filter(isPlayed));
}

export function phaseQualifiers(plan: PhasePlan, entrants: readonly Seeded[], matches: readonly ArenaMatch[], format: FormatConfig): Seeded[] {
  const { config } = plan;
  const entry = new Map(entrants.map(entrant => [entrant.id, entrant]));
  const own = phaseMatches(matches, plan.index).filter(isPlayed);
  if (config.kind === 'groups') {
    const ranked = groupMembers(entrants, config.groups).map(members => {
      const ids = new Set(members.map(member => member.id));
      const groupMatches = own.filter(match => ids.has(match.a!));
      const standings = standingsOf(
        members.map(member => member.id),
        groupMatches,
      );
      return rankStandings(standings, format.tiebreaks, groupMatches);
    });
    const seeds = new Map(entrants.map((entrant, seed) => [entrant.id, seed]));
    const qualifiers: Standing[] = [];
    for (let position = 0; position < config.qualifiersPerGroup; position++) {
      const tier = ranked.flatMap(group => (group[position] ? [{ ...group[position], seed: seeds.get(group[position].id)! }] : []));
      qualifiers.push(...rankStandings(tier, format.tiebreaks));
    }
    return qualifiers.map(standing => withEntryMatch(standing, entry));
  }
  if (config.kind === 'swiss' || config.kind === 'league') {
    return rankedPhase(plan, entrants, matches, format)
      .slice(0, plan.advancing)
      .map(standing => withEntryMatch(standing, entry));
  }
  return [];
}
