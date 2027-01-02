import { DEFAULT_MATCH_HOURS, isHour, isRecord, parseMatchHours } from './arena.rules';
import type { ArenaEditionRecord } from './arena.ports';
import type { ArenaEditionStatus, ArenaRewards } from './arena.types';
import type { ArenaDiscipline, ArenaEntrant } from './discipline';
import { seedOrder } from './formats/elimination';
import type { ArenaMatch, BestOf, FormatConfig, SlotSource } from './formats/format.types';

export const LEGACY_DISCIPLINE = 'kickoff';

const LEGACY_SIZES = [8, 16, 32];
const LEGACY_SINGLE_FORMAT: FormatConfig = { phases: [{ kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: [] };

export interface StoredEdition {
  _id: { toString(): string } | string;
  discipline?: string;
  number: number;
  status: ArenaEditionStatus;
  startsAt: Date | string;
  size?: number;
  fillBots?: boolean;
  matchHours?: number[];
  formatConfig?: FormatConfig;
  settings?: unknown;
  format?: string;
  config?: Record<string, unknown>;
  roundHour?: number;
  bracketSize?: number;
  rewards: ArenaRewards;
  registrations?: Record<string, unknown>[];
  entrants?: Record<string, unknown>[];
  matches?: Partial<ArenaMatch>[];
  rounds?: { index: number; resolvesAt: Date | string; resolved: boolean }[];
  awardsAt?: Date | string | null;
  rewardsPaidAt?: Date | string | null;
  finishedAt?: Date | string | null;
  createdAt: Date | string;
  engineVersion: number;
  revision?: number;
}

const bestOf = (raw: unknown, fallback: BestOf): BestOf => (raw === 3 || raw === 5 ? raw : fallback);

interface LegacyStructure {
  size: number;
  matchHours: number[];
  format: FormatConfig;
}

export function legacyStructure(doc: Pick<StoredEdition, 'format' | 'config' | 'roundHour' | 'bracketSize'>): LegacyStructure {
  const config = doc.config ?? {};
  const roundHour = isHour(doc.roundHour) ? [doc.roundHour] : null;
  const matchHours = parseMatchHours(config.matchHours) ?? roundHour ?? DEFAULT_MATCH_HOURS;
  const declaredSize = (config.bracketSize ?? doc.bracketSize) as number;
  const size = LEGACY_SIZES.includes(declaredSize) ? declaredSize : 16;
  if (doc.format !== 'swiss') return { size, matchHours, format: LEGACY_SINGLE_FORMAT };
  return {
    size,
    matchHours,
    format: {
      phases: [
        { kind: 'swiss', wins: 3, qualifiers: size / 2, bestOf: bestOf(config.swissBestOf, 3) },
        { kind: 'double-elimination', bestOf: bestOf(config.bracketBestOf, 5), grandFinalReset: typeof config.grandFinalReset === 'boolean' ? config.grandFinalReset : true },
      ],
      tiebreaks: ['game-diff'],
    },
  };
}

function legacyMatch(match: Partial<ArenaMatch>, swiss: boolean): ArenaMatch {
  const round = match.round!;
  const slot = match.slot!;
  const feeder = (offset: number): SlotSource => ({ match: `r${round - 1}m${slot * 2 + offset}`, take: 'winner' });
  const stage = match.stage ?? 'upper';
  return {
    ...(match as ArenaMatch),
    stage,
    step: match.step ?? round,
    from: match.from ?? (round === 0 ? [null, null] : [feeder(0), feeder(1)]),
    phase: match.phase ?? (swiss && stage !== 'swiss' ? 1 : 0),
  };
}

export function legacyMatches(matches: readonly Partial<ArenaMatch>[], swiss: boolean): ArenaMatch[] {
  const normalized = matches.map(match => legacyMatch(match, swiss));
  const openings = normalized.filter(match => match.stage === 'upper' && match.round === 0 && !match.seeds);
  if (openings.length === 0) return normalized;
  const order = seedOrder(openings.length * 2);
  return normalized.map(match => (openings.includes(match) ? { ...match, seeds: [order[match.slot * 2], order[match.slot * 2 + 1]] } : match));
}

const toDate = (value: Date | string) => new Date(value);
const toOptionalDate = (value: Date | string | null | undefined) => (value ? new Date(value) : null);

export function toEntrant<Profile>(raw: Record<string, unknown>, discipline: Pick<ArenaDiscipline<Profile>, 'readProfile'>): ArenaEntrant<Profile> {
  return {
    id: String(raw.id),
    name: String(raw.name),
    isBot: Boolean(raw.isBot),
    profile: discipline.readProfile(isRecord(raw.profile) ? raw.profile : raw),
  };
}

export function toEditionRecord<Profile, Settings>(doc: StoredEdition, discipline: ArenaDiscipline<Profile, Settings>): ArenaEditionRecord<Settings, Profile> {
  const structure = doc.formatConfig && doc.size && doc.matchHours ? { size: doc.size, matchHours: doc.matchHours, format: doc.formatConfig } : legacyStructure(doc);
  const swiss = !doc.formatConfig && doc.format === 'swiss';
  return {
    id: doc._id.toString(),
    discipline: discipline.id,
    number: doc.number,
    status: doc.status,
    startsAt: toDate(doc.startsAt),
    size: structure.size,
    fillBots: doc.fillBots !== false,
    matchHours: structure.matchHours,
    format: structure.format,
    settings: discipline.readSettings(doc.settings ?? doc.config),
    rewards: doc.rewards,
    registrations: (doc.registrations ?? []).map(entrant => toEntrant(entrant, discipline)),
    entrants: (doc.entrants ?? []).map(entrant => toEntrant(entrant, discipline)),
    matches: doc.formatConfig ? ((doc.matches ?? []) as ArenaMatch[]) : legacyMatches(doc.matches ?? [], swiss),
    rounds: (doc.rounds ?? []).map(round => ({ ...round, resolvesAt: toDate(round.resolvesAt) })),
    awardsAt: toOptionalDate(doc.awardsAt),
    rewardsPaidAt: toOptionalDate(doc.rewardsPaidAt),
    finishedAt: toOptionalDate(doc.finishedAt),
    createdAt: toDate(doc.createdAt),
    engineVersion: doc.engineVersion,
    revision: doc.revision ?? 0,
  };
}
