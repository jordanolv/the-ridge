import { BEST_OFS, PHASE_KINDS, TIEBREAKS, type BestOf, type FormatConfig, type PhaseConfig, type PhaseKind, type Tiebreak } from './format.types';
import { groupSizes, isElimination, plannedStepCount, planFormat, type PhasePlan } from './phases';

export const MIN_ENTRANTS = 4;
export const MAX_ENTRANTS = 32;
export const MAX_PHASES = 3;
export const MAX_STEPS = 48;
export const SWISS_WINS: readonly number[] = [2, 3, 4];
export const MAX_GROUPS = 8;

export const PHASE_LABELS: Record<PhaseKind, string> = {
  groups: 'Phase de groupes',
  swiss: 'Phase suisse',
  league: 'Ligue',
  'single-elimination': 'Élimination simple',
  'double-elimination': 'Double élimination',
};

export const TIEBREAK_LABELS: Record<Tiebreak, string> = {
  'game-diff': 'Différence de manches',
  'games-won': 'Manches gagnées',
  'head-to-head': 'Confrontation directe',
  buchholz: 'Buchholz (victoires des adversaires)',
};

export const DEFAULT_TIEBREAKS: Tiebreak[] = ['game-diff'];

export const FORMAT_PRESETS: { id: string; label: string; format: FormatConfig }[] = [
  {
    id: 'swiss-double',
    label: 'Suisse → double élimination',
    format: { phases: [{ kind: 'swiss', wins: 3, qualifiers: 8, bestOf: 3 }, { kind: 'double-elimination', bestOf: 5, grandFinalReset: true }], tiebreaks: ['game-diff'] },
  },
  {
    id: 'groups-single',
    label: 'Groupes → élimination simple',
    format: { phases: [{ kind: 'groups', groups: 4, qualifiersPerGroup: 2, legs: 1, bestOf: 3 }, { kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: ['head-to-head', 'game-diff'] },
  },
  {
    id: 'groups-double',
    label: 'Groupes → double élimination',
    format: { phases: [{ kind: 'groups', groups: 4, qualifiersPerGroup: 2, legs: 1, bestOf: 3 }, { kind: 'double-elimination', bestOf: 3, grandFinalReset: true }], tiebreaks: ['head-to-head', 'game-diff'] },
  },
  {
    id: 'league',
    label: 'Ligue seule',
    format: { phases: [{ kind: 'league', legs: 1, qualifiers: 4, bestOf: 3 }], tiebreaks: ['head-to-head', 'game-diff'] },
  },
  {
    id: 'league-playoffs',
    label: 'Ligue → playoffs',
    format: { phases: [{ kind: 'league', legs: 1, qualifiers: 4, bestOf: 3 }, { kind: 'single-elimination', bestOf: 5, finalBestOf: 5 }], tiebreaks: ['head-to-head', 'game-diff'] },
  },
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isInteger = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const parseBestOf = (value: unknown): BestOf | null => (BEST_OFS.includes(value as BestOf) ? (value as BestOf) : null);
const parseLegs = (value: unknown): 1 | 2 | null => (value === 1 || value === 2 ? value : null);

function parsePhase(raw: unknown): PhaseConfig | null {
  if (!isRecord(raw) || !PHASE_KINDS.includes(raw.kind as PhaseKind)) return null;
  const bestOf = parseBestOf(raw.bestOf);
  if (!bestOf) return null;
  switch (raw.kind as PhaseKind) {
    case 'groups': {
      const legs = parseLegs(raw.legs);
      if (!legs || !isInteger(raw.groups, 2, MAX_GROUPS) || !isInteger(raw.qualifiersPerGroup, 1, MAX_ENTRANTS)) return null;
      return { kind: 'groups', groups: raw.groups, qualifiersPerGroup: raw.qualifiersPerGroup, legs, bestOf };
    }
    case 'swiss':
      if (!SWISS_WINS.includes(raw.wins as number) || !isInteger(raw.qualifiers, 1, MAX_ENTRANTS)) return null;
      return { kind: 'swiss', wins: raw.wins as number, qualifiers: raw.qualifiers, bestOf };
    case 'league': {
      const legs = parseLegs(raw.legs);
      if (!legs || !isInteger(raw.qualifiers, 1, MAX_ENTRANTS)) return null;
      return { kind: 'league', legs, qualifiers: raw.qualifiers, bestOf };
    }
    case 'single-elimination': {
      const finalBestOf = parseBestOf(raw.finalBestOf);
      return finalBestOf ? { kind: 'single-elimination', bestOf, finalBestOf } : null;
    }
    case 'double-elimination':
      return typeof raw.grandFinalReset === 'boolean' ? { kind: 'double-elimination', bestOf, grandFinalReset: raw.grandFinalReset } : null;
  }
}

export type FormatCheck = { ok: true; format: FormatConfig } | { ok: false; error: string };

const invalid = (error: string): FormatCheck => ({ ok: false, error });

function checkPhase(phase: PhaseConfig, entrants: number, last: boolean): string | null {
  const label = PHASE_LABELS[phase.kind];
  if (phase.kind === 'groups') {
    if (last) return 'La phase de groupes doit être suivie d’une autre phase.';
    const smallest = Math.min(...groupSizes(entrants, phase.groups));
    if (smallest < 3) return `${label} : ${entrants} participants pour ${phase.groups} groupes, il en faut au moins 3 par groupe.`;
    if (phase.qualifiersPerGroup >= smallest) return `${label} : ${phase.qualifiersPerGroup} qualifiés par groupe, il faut en éliminer au moins un.`;
    return null;
  }
  if (phase.kind === 'swiss' || phase.kind === 'league') {
    if (entrants < 4) return `${label} : il faut au moins 4 participants (${entrants} ici).`;
    if (!last && (phase.qualifiers < 2 || phase.qualifiers >= entrants)) return `${label} : entre 2 et ${entrants - 1} qualifiés.`;
    return null;
  }
  if (!last) return `${label} : une phase à élimination termine le tournoi.`;
  const minimum = phase.kind === 'double-elimination' ? 3 : 2;
  return entrants < minimum ? `${label} : il faut au moins ${minimum} participants (${entrants} ici).` : null;
}

export function validateFormat(raw: unknown, size: number): FormatCheck {
  if (!isRecord(raw) || !Array.isArray(raw.phases)) return invalid('Format manquant.');
  if (!isInteger(size, 2, MAX_ENTRANTS)) return invalid(`Entre 2 et ${MAX_ENTRANTS} participants.`);
  if (raw.phases.length === 0 || raw.phases.length > MAX_PHASES) return invalid(`Entre 1 et ${MAX_PHASES} phases.`);
  const phases = raw.phases.map(parsePhase);
  if (phases.some(phase => phase === null)) return invalid('Une phase est mal réglée.');
  const kinds = phases.map(phase => phase!.kind);
  if (new Set(kinds).size !== kinds.length) return invalid('Chaque type de phase ne sert qu’une fois.');
  if (kinds.filter(isElimination).length > 1) return invalid('Une seule phase à élimination par tournoi.');
  const tiebreaks = Array.isArray(raw.tiebreaks) ? raw.tiebreaks : [];
  if (!tiebreaks.every(tiebreak => TIEBREAKS.includes(tiebreak as Tiebreak)) || new Set(tiebreaks).size !== tiebreaks.length) return invalid('Départages invalides.');
  const format: FormatConfig = { phases: phases as PhaseConfig[], tiebreaks: tiebreaks as Tiebreak[] };

  let entrants = size;
  for (const [index, phase] of format.phases.entries()) {
    const error = checkPhase(phase, entrants, index === format.phases.length - 1);
    if (error) return invalid(error);
    entrants = phase.kind === 'groups' ? phase.groups * phase.qualifiersPerGroup : phase.kind === 'swiss' || phase.kind === 'league' ? phase.qualifiers : entrants;
  }
  const steps = plannedStepCount(planFormat(format, size));
  if (steps > MAX_STEPS) return invalid(`${steps} passages : ${MAX_STEPS} au plus.`);
  return { ok: true, format };
}

export function formatOutline(format: FormatConfig): string {
  return format.phases.map(phase => PHASE_LABELS[phase.kind]).join(' → ');
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function phaseSentence(phase: PhaseConfig, entrants: number, index: number, last: boolean): string {
  const legs = 'legs' in phase && phase.legs === 2 ? ' aller-retour' : '';
  const qualified = index > 0 ? ` pour les ${entrants} qualifiés` : '';
  switch (phase.kind) {
    case 'swiss':
      return `phase suisse en BO${phase.bestOf} (${phase.wins} victoires qualifient, ${phase.wins} défaites éliminent)`;
    case 'groups':
      return `${phase.groups} groupes${legs} en BO${phase.bestOf}, ${plural(phase.qualifiersPerGroup, 'qualifié')} par groupe`;
    case 'league':
      return `ligue${legs} en BO${phase.bestOf}${qualified}${last ? '' : `, ${plural(phase.qualifiers, 'qualifié')}`}`;
    case 'single-elimination':
      return `élimination directe en BO${phase.bestOf}${qualified}${phase.finalBestOf !== phase.bestOf ? `, finale en BO${phase.finalBestOf}` : ''}`;
    case 'double-elimination':
      return `double élimination en BO${phase.bestOf}${qualified}${phase.grandFinalReset ? ', grande finale avec reset' : ''}`;
  }
}

const capitalized = (sentence: string) => `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;

export function describePhase(plan: Pick<PhasePlan, 'config' | 'entrants' | 'index'>, phaseCount: number): string {
  return capitalized(phaseSentence(plan.config, plan.entrants, plan.index, plan.index === phaseCount - 1));
}

export function describeFormat(format: FormatConfig, size: number): string {
  const plans = planFormat(format, size);
  const sentence = plans.map(plan => phaseSentence(plan.config, plan.entrants, plan.index, plan.index === plans.length - 1)).join(', puis ');
  return `${capitalized(sentence)}.`;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const halfPowerOfTwo = (entrants: number) => Math.max(2, 2 ** Math.floor(Math.log2(Math.max(2, entrants / 2))));

export function fitFormat(format: FormatConfig, size: number): FormatConfig {
  let entrants = size;
  const phases = format.phases.map((phase, index): PhaseConfig => {
    if (index === format.phases.length - 1) return phase;
    if (phase.kind === 'groups') {
      const groups = clamp(phase.groups, 2, Math.max(2, Math.min(MAX_GROUPS, Math.floor(entrants / 3))));
      const qualifiersPerGroup = clamp(phase.qualifiersPerGroup, 1, Math.max(1, Math.min(...groupSizes(entrants, groups)) - 1));
      entrants = groups * qualifiersPerGroup;
      return { ...phase, groups, qualifiersPerGroup };
    }
    if (phase.kind === 'swiss' || phase.kind === 'league') {
      const minimum = format.phases[index + 1].kind === 'double-elimination' ? 3 : 2;
      const qualifiers = phase.qualifiers >= minimum && phase.qualifiers < entrants ? phase.qualifiers : clamp(halfPowerOfTwo(entrants), minimum, entrants - 1);
      entrants = qualifiers;
      return { ...phase, qualifiers };
    }
    return phase;
  });
  return { ...format, phases };
}

export function formatForDraw(format: FormatConfig, size: number): FormatConfig {
  if (validateFormat(format, size).ok) return format;
  if (size >= MIN_ENTRANTS) {
    const fitted = fitFormat(format, size);
    if (validateFormat(fitted, size).ok) return fitted;
  }
  const last = format.phases[format.phases.length - 1];
  const finals = { ...format, phases: [last] };
  if (validateFormat(finals, size).ok) return finals;
  return { ...format, phases: [{ kind: 'single-elimination', bestOf: last.bestOf, finalBestOf: last.bestOf }] };
}
