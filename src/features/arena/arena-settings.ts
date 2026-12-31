import { DEFAULT_CHANNEL_SETTINGS, DEFAULT_MATCH_HOURS, DEFAULT_REWARDS, isRecord, parseMatchHours, parseRewards } from './arena.rules';
import type { ArenaAdminSettings, ArenaLaunchInput } from './arena.types';
import type { ArenaDiscipline } from './discipline';
import { MIN_ENTRANTS, validateFormat } from './formats/format.rules';
import { legacyStructure } from './legacy';

export function defaultArenaSettings<Settings>(discipline: ArenaDiscipline<unknown, Settings>, now: Date): ArenaAdminSettings<Settings> {
  const inThreeDays = new Date(now.getTime() + 3 * 24 * 3600_000);
  inThreeDays.setUTCMinutes(0, 0, 0);
  return {
    announceChannelId: null,
    channel: DEFAULT_CHANNEL_SETTINGS,
    recurrence: { enabled: false, registrationDays: 3 },
    defaults: {
      startsAt: inThreeDays.toISOString(),
      size: discipline.defaults.size,
      fillBots: true,
      matchHours: DEFAULT_MATCH_HOURS,
      format: discipline.defaults.format,
      settings: discipline.defaults.settings,
      rewards: DEFAULT_REWARDS,
    },
  };
}

export function readLaunchDefaults<Settings>(raw: unknown, discipline: ArenaDiscipline<unknown, Settings>, fallback: ArenaLaunchInput<Settings>): ArenaLaunchInput<Settings> {
  if (!isRecord(raw)) return fallback;
  const legacy = raw.format === undefined || typeof raw.format === 'string' || 'bracketSize' in raw;
  const structure = legacy ? legacyStructure({ format: 'swiss', config: raw }) : null;
  const size = structure?.size ?? (typeof raw.size === 'number' ? raw.size : fallback.size);
  const format = size >= MIN_ENTRANTS ? validateFormat(structure?.format ?? raw.format, size) : null;
  return {
    startsAt: typeof raw.startsAt === 'string' ? raw.startsAt : fallback.startsAt,
    fillBots: raw.fillBots !== false,
    size: format?.ok ? size : fallback.size,
    matchHours: parseMatchHours(raw.matchHours) ?? fallback.matchHours,
    format: format?.ok ? format.format : fallback.format,
    settings: discipline.parseSettings(legacy ? raw : raw.settings) ?? fallback.settings,
    rewards: parseRewards(raw.rewards) ?? fallback.rewards,
  };
}
