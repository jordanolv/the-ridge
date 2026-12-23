import { ENGINE_VERSION, playSeries, REGULATION_SECONDS } from '../engine/match-engine';
import { createRng, hashSeed, shuffled } from '../engine/rng';
import { runToEnd, type Stepwise } from '../engine/stepwise';
import type { KickoffFormat, KickoffFormatConfig, KickoffStage } from '../kickoff.types';
import { isGrandFinalReset, loserOf, winnerOf, type KickoffEntrant, type KickoffMatch, type PlayedGame } from './bracket';
import { makeBots } from './bots';
import { buildPlayoffs, seedPlayoffs } from './playoffs';
import { drawSingleElimination } from './single-elimination';
import { rankSwiss, SWISS_ROUNDS, swissRound, swissStandings, swissStatus } from './swiss';

export interface KickoffTournament {
  entrants: KickoffEntrant[];
  matches: KickoffMatch[];
}

export function drawTournament(editionId: string, humans: readonly KickoffEntrant[], config: KickoffFormatConfig): KickoffTournament {
  const size = config.bracketSize;
  if (humans.length > size) throw new Error(`${humans.length} inscrits pour un tournoi de ${size}`);
  const rng = createRng(hashSeed(editionId, 'draw'));
  const entrants = [...shuffled(humans, rng), ...makeBots(size - humans.length, rng)];
  return {
    entrants,
    matches: [
      ...swissRound(0, swissStandings(entrants, []), config.swissBestOf),
      ...buildPlayoffs(size / 2, config.bracketBestOf, config.grandFinalReset, SWISS_ROUNDS),
    ],
  };
}

export function drawEdition(editionId: string, humans: readonly KickoffEntrant[], format: KickoffFormat, config: KickoffFormatConfig): KickoffTournament {
  return format === 'single' ? drawSingleElimination(editionId, humans, config.bracketSize) : drawTournament(editionId, humans, config);
}

export function stepCount(matches: readonly KickoffMatch[]): number {
  return Math.max(...matches.map(match => match.step)) + 1;
}

export interface ResolvedStep {
  tournament: KickoffTournament;
  played: PlayedGame[];
}

export function* resolvingStep(
  editionId: string,
  tournament: KickoffTournament,
  step: number,
  engineVersion = ENGINE_VERSION,
  gameSeconds = REGULATION_SECONDS,
): Stepwise<ResolvedStep> {
  const entrants = new Map(tournament.entrants.map(entrant => [entrant.id, entrant]));
  const played: PlayedGame[] = [];
  const resolved: KickoffMatch[] = [];
  for (const match of tournament.matches) {
    if (match.step !== step || match.winner || match.skipped) {
      resolved.push(match);
      continue;
    }
    if (isGrandFinalReset(match) && !match.a) {
      resolved.push({ ...match, skipped: true });
      continue;
    }
    const a = match.a ? entrants.get(match.a) : undefined;
    const b = match.b ? entrants.get(match.b) : undefined;
    if (!a || !b) throw new Error(`Match ${match.id} incomplet`);
    const series = yield* playSeries(hashSeed(editionId, match.id), match.bestOf, a, b, engineVersion, gameSeconds);
    for (const replay of series.games) played.push({ matchId: match.id, replay });
    resolved.push({
      ...match,
      wins: series.wins,
      winner: series.winner,
      games: series.games.map(game => ({ index: game.index, score: game.score, overtime: game.overtime })),
    });
  }
  const matches = fillGrandFinalReset(advanceSwiss(tournament.entrants, propagate(resolved), step));
  return { tournament: { ...tournament, matches }, played };
}

export function resolveStep(editionId: string, tournament: KickoffTournament, step: number, engineVersion = ENGINE_VERSION, gameSeconds = REGULATION_SECONDS): ResolvedStep {
  return runToEnd(resolvingStep(editionId, tournament, step, engineVersion, gameSeconds));
}

function propagate(matches: KickoffMatch[]): KickoffMatch[] {
  const byId = new Map(matches.map(match => [match.id, match]));
  return matches.map(match => {
    const fill = (current: string | null, index: 0 | 1): string | null => {
      const source = match.from[index];
      const feeder = source && byId.get(source.match);
      if (current || !source || !feeder) return current;
      if (source.take === 'winner') return winnerOf(feeder);
      if (source.take === 'loser') return loserOf(feeder);
      return current;
    };
    const a = fill(match.a, 0);
    const b = fill(match.b, 1);
    return a === match.a && b === match.b ? match : { ...match, a, b };
  });
}

function advanceSwiss(entrants: readonly KickoffEntrant[], matches: KickoffMatch[], step: number): KickoffMatch[] {
  const round = matches.filter(match => match.stage === 'swiss' && match.step === step);
  if (round.length === 0 || round.some(match => !match.winner)) return matches;
  const standings = swissStandings(entrants, matches);
  const bestOf = round[0].bestOf;
  if (standings.some(standing => swissStatus(standing) === 'active')) {
    const next = round[0].round + 1;
    if (matches.some(match => match.stage === 'swiss' && match.round === next)) return matches;
    if (next >= SWISS_ROUNDS) throw new Error('Swiss : des pilotes restent en lice après le dernier tour');
    return [...matches, ...swissRound(next, standings, bestOf)];
  }
  const firstUpper = matches.filter(match => match.stage === 'upper' && match.round === 0);
  if (firstUpper.every(match => match.a && match.b)) return matches;
  const qualified = rankSwiss(standings.filter(standing => swissStatus(standing) === 'qualified'));
  if (qualified.length !== firstUpper.length * 2) throw new Error(`Swiss : ${qualified.length} qualifiés pour ${firstUpper.length * 2} places`);
  return seedPlayoffs(matches, qualified);
}

function fillGrandFinalReset(matches: KickoffMatch[]): KickoffMatch[] {
  const grandFinal = matches.find(match => match.stage === 'final' && match.round === 0);
  if (grandFinal?.winner !== 'b') return matches;
  return matches.map(match => (isGrandFinalReset(match) && !match.a ? { ...match, a: grandFinal.a, b: grandFinal.b } : match));
}

const UPPER_NAMES = ['Finale upper', 'Demies upper', 'Quarts upper', 'Huitièmes upper'];
const SINGLE_NAMES = ['Finale', 'Demi-finales', 'Quarts de finale', 'Huitièmes de finale', 'Seizièmes de finale'];

export function roundName(format: KickoffFormat, stage: KickoffStage, round: number, roundsInStage: number): string {
  const remaining = roundsInStage - round - 1;
  if (stage === 'swiss') return `Swiss · tour ${round + 1}`;
  if (stage === 'upper') return (format === 'single' ? SINGLE_NAMES : UPPER_NAMES)[remaining] ?? `Upper · tour ${round + 1}`;
  if (stage === 'lower') return remaining === 0 ? 'Finale lower' : `Lower · tour ${round + 1}`;
  return round === 0 ? 'Grande finale' : 'Reset éventuel';
}

export function roundsByStage(matches: readonly KickoffMatch[]): Map<KickoffStage, number> {
  const counts = new Map<KickoffStage, number>();
  for (const match of matches) counts.set(match.stage, Math.max(counts.get(match.stage) ?? 0, match.round + 1));
  return counts;
}

export function matchRoundName(format: KickoffFormat, matches: readonly KickoffMatch[], match: Pick<KickoffMatch, 'stage' | 'round'>): string {
  const total = match.stage === 'swiss' ? SWISS_ROUNDS : (roundsByStage(matches).get(match.stage) ?? 1);
  return roundName(format, match.stage, match.round, total);
}

export function stepNames(format: KickoffFormat, matches: readonly KickoffMatch[], steps: number): string[] {
  return Array.from({ length: steps }, (_, step) => {
    if (format === 'swiss' && step < SWISS_ROUNDS) return roundName(format, 'swiss', step, SWISS_ROUNDS);
    const names = matches.filter(match => match.step === step).map(match => matchRoundName(format, matches, match));
    return [...new Set(names)].join(' + ') || `Passage ${step + 1}`;
  });
}

export function plannedSteps(config: KickoffFormatConfig): string[] {
  const playoffs = buildPlayoffs(config.bracketSize / 2, config.bracketBestOf, config.grandFinalReset, SWISS_ROUNDS);
  return stepNames('swiss', playoffs, stepCount(playoffs));
}

export function matchCode(match: Pick<KickoffMatch, 'stage' | 'round' | 'slot'>): string {
  if (match.stage === 'final') return match.round === 0 ? 'GF' : 'Reset';
  const prefix = { swiss: 'S', upper: 'U', lower: 'L' }[match.stage];
  return `${prefix}${match.round + 1}.${match.slot + 1}`;
}
