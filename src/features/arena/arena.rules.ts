import type { ArenaChannelSettings, ArenaLaunchInput, ArenaRewards } from './arena.types';
import { isRecord, MAX_ENTRANTS, MIN_ENTRANTS, validateFormat } from './formats/format.rules';

export { isRecord };

export const REWARD_CAP_PER_PLACE = 50;
export const REWARD_BUDGET_PER_EDITION = 150;
export const DEFAULT_REWARDS: ArenaRewards = { champion: 50, finalist: 30, semifinalist: 15 };
export const NO_REWARDS: ArenaRewards = { champion: 0, finalist: 0, semifinalist: 0 };

export const MAX_MATCH_HOURS = 4;
export const DEFAULT_MATCH_HOURS = [18, 21];

function rewardAmount(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= REWARD_CAP_PER_PLACE ? raw : null;
}

export function rewardsTotal(rewards: ArenaRewards): number {
  return rewards.champion + rewards.finalist + 2 * rewards.semifinalist;
}

export function parseRewards(raw: unknown): ArenaRewards | null {
  if (!isRecord(raw)) return null;
  const champion = rewardAmount(raw.champion);
  const finalist = rewardAmount(raw.finalist);
  const semifinalist = rewardAmount(raw.semifinalist);
  if (champion === null || finalist === null || semifinalist === null) return null;
  const rewards = { champion, finalist, semifinalist };
  return rewardsTotal(rewards) <= REWARD_BUDGET_PER_EDITION ? rewards : null;
}

export const isHour = (raw: unknown): raw is number => typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 23;

export function parseMatchHours(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MATCH_HOURS || !raw.every(isHour)) return null;
  const hours = [...new Set(raw)].sort((left, right) => left - right);
  return hours.length === raw.length ? hours : null;
}

export const CHANNEL_DELETE_DAYS: readonly number[] = [0, 1, 3, 7, 14, 30];
export const DEFAULT_CHANNEL_SETTINGS: ArenaChannelSettings = { enabled: true, categoryId: null, archiveCategoryId: null, deleteAfterDays: 30 };

export const SNOWFLAKE = /^\d{17,20}$/;
const isOptionalSnowflake = (value: unknown): value is string | null => value === null || (typeof value === 'string' && SNOWFLAKE.test(value));

export function withChannelDefaults(raw: Partial<ArenaChannelSettings> | null | undefined): ArenaChannelSettings {
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_CHANNEL_SETTINGS.enabled,
    categoryId: isOptionalSnowflake(raw?.categoryId) ? raw.categoryId : null,
    archiveCategoryId: isOptionalSnowflake(raw?.archiveCategoryId) ? raw.archiveCategoryId : null,
    deleteAfterDays: CHANNEL_DELETE_DAYS.includes(raw?.deleteAfterDays as number) ? raw!.deleteAfterDays! : DEFAULT_CHANNEL_SETTINGS.deleteAfterDays,
  };
}

export function parseChannelSettingsPatch(raw: unknown, current: ArenaChannelSettings): ArenaChannelSettings | null {
  if (!isRecord(raw)) return null;
  const next = { ...current };
  if ('enabled' in raw) {
    if (typeof raw.enabled !== 'boolean') return null;
    next.enabled = raw.enabled;
  }
  for (const key of ['categoryId', 'archiveCategoryId'] as const) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (!isOptionalSnowflake(value)) return null;
    next[key] = value;
  }
  if ('deleteAfterDays' in raw) {
    if (!CHANNEL_DELETE_DAYS.includes(raw.deleteAfterDays as number)) return null;
    next.deleteAfterDays = raw.deleteAfterDays as number;
  }
  return next;
}

export const LAUNCH_ERRORS = {
  startsAt: 'La clôture des inscriptions doit être une date future.',
  size: `Taille de tournoi invalide (${MIN_ENTRANTS} à ${MAX_ENTRANTS}).`,
  matchHours: 'Heures des passages invalides : 1 à 4 heures différentes, de 0 à 23.',
  rewards: 'Récompenses invalides : 50 au plus par place, 150 au total par édition.',
} as const;

export type LaunchParse<Settings> = { ok: true; input: ArenaLaunchInput<Settings> } | { ok: false; error: string };

export function parseLaunchInput<Settings>(raw: unknown, now: Date, parseSettings: (raw: unknown) => Settings | null, settingsError: string): LaunchParse<Settings> {
  const fail = (error: string): LaunchParse<Settings> => ({ ok: false, error });
  if (!isRecord(raw)) return fail(LAUNCH_ERRORS.startsAt);
  const startsAt = typeof raw.startsAt === 'string' ? new Date(raw.startsAt) : null;
  if (!startsAt || Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= now.getTime()) return fail(LAUNCH_ERRORS.startsAt);
  if (raw.fillBots !== undefined && typeof raw.fillBots !== 'boolean') return fail('Option de remplissage par des bots invalide.');
  const size = raw.size;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < MIN_ENTRANTS || size > MAX_ENTRANTS) return fail(LAUNCH_ERRORS.size);
  const matchHours = parseMatchHours(raw.matchHours);
  if (!matchHours) return fail(LAUNCH_ERRORS.matchHours);
  const format = validateFormat(raw.format, size);
  if ('error' in format) return fail(format.error);
  const settings = parseSettings(raw.settings);
  if (!settings) return fail(settingsError);
  const rewards = parseRewards(raw.rewards);
  if (!rewards) return fail(LAUNCH_ERRORS.rewards);
  return { ok: true, input: { startsAt: startsAt.toISOString(), size, fillBots: raw.fillBots !== false, matchHours, format: format.format, settings, rewards } };
}
