import {
  KICKOFF_BEST_OFS,
  KICKOFF_BRACKET_SIZES,
  KICKOFF_CAR_BODIES,
  KICKOFF_DECALS,
  KICKOFF_GAME_SECONDS,
  KICKOFF_STATS,
  type KickoffBestOf,
  type KickoffBracketSize,
  type KickoffFormatConfig,
  type KickoffCar,
  type KickoffCarBody,
  type KickoffChannelSettings,
  type KickoffDecal,
  type KickoffGameSeconds,
  type KickoffHitbox,
  type KickoffLaunchInput,
  type KickoffProfileInput,
  type KickoffRewards,
  type KickoffStat,
  type KickoffStats,
} from './kickoff.types';

export const STAT_BUDGET = 30;
export const STAT_MIN = 1;
export const STAT_MAX = 10;

export const STAT_LABELS: Record<KickoffStat, { label: string; emoji: string; hint: string }> = {
  shooting: { label: 'Tir', emoji: '🎯', hint: 'Cadre et puissance des frappes au sol' },
  aerial: { label: 'Aérienne', emoji: '🪂', hint: 'Frappes en l’air, plus dures à arrêter' },
  demo: { label: 'Bump / Démo', emoji: '💥', hint: 'Démolir l’adversaire pour ouvrir le but' },
  defense: { label: 'Défense', emoji: '🧱', hint: 'Arrêts, dégagements et interceptions' },
  speed: { label: 'Vitesse / Kickoff', emoji: '⚡', hint: 'Kickoffs gagnés, échappe aux démos' },
};

export interface KickoffArchetype {
  id: string;
  label: string;
  emoji: string;
  pitch: string;
  stats: KickoffStats;
}

export const ARCHETYPES: readonly KickoffArchetype[] = [
  { id: 'buteur', label: 'Buteur', emoji: '🎯', pitch: 'Frappe dès qu’il voit le cadre.', stats: { shooting: 10, aerial: 4, demo: 3, defense: 5, speed: 8 } },
  { id: 'voltigeur', label: 'Voltigeur', emoji: '🪂', pitch: 'Vit au plafond, finit en l’air.', stats: { shooting: 4, aerial: 10, demo: 3, defense: 5, speed: 8 } },
  { id: 'demolisseur', label: 'Démolisseur', emoji: '💥', pitch: 'Fait le vide avant de marquer.', stats: { shooting: 5, aerial: 3, demo: 10, defense: 5, speed: 7 } },
  { id: 'muraille', label: 'Muraille', emoji: '🧱', pitch: 'Rien ne passe, tout repart en contre.', stats: { shooting: 5, aerial: 4, demo: 5, defense: 10, speed: 6 } },
  { id: 'polyvalent', label: 'Polyvalent', emoji: '⚖️', pitch: 'Aucun point faible, aucun excès.', stats: { shooting: 6, aerial: 6, demo: 6, defense: 6, speed: 6 } },
];

export const CAR_BODIES: Record<KickoffCarBody, { label: string; hitbox: KickoffHitbox; pitch: string }> = {
  octane: { label: 'Octane', hitbox: 'octane', pitch: 'Polyvalente, nez rond et haut' },
  fennec: { label: 'Fennec', hitbox: 'octane', pitch: 'Gabarit Octane, lignes carrées' },
  dominus: { label: 'Dominus', hitbox: 'dominus', pitch: 'Longue et basse, frappe fort' },
  plank: { label: 'Plank', hitbox: 'plank', pitch: 'Très plate et large, faite pour bumper' },
  breakout: { label: 'Breakout', hitbox: 'breakout', pitch: 'Fine et pointue, rapide' },
  hybrid: { label: 'Hybrid', hitbox: 'hybrid', pitch: 'Entre Octane et Dominus, à l’aise en l’air' },
  merc: { label: 'Merc', hitbox: 'merc', pitch: 'Haute et massive, un mur devant le but' },
};

export const HITBOX_LABELS: Record<KickoffHitbox, string> = {
  octane: 'Gabarit Octane',
  dominus: 'Gabarit Dominus',
  plank: 'Gabarit Plank',
  breakout: 'Gabarit Breakout',
  hybrid: 'Gabarit Hybrid',
  merc: 'Gabarit Merc',
};

export const HITBOX_TRAITS: Record<KickoffHitbox, Partial<Record<KickoffStat, number>>> = {
  octane: {},
  dominus: { shooting: 0.5, defense: -0.5 },
  plank: { demo: 0.5, aerial: -0.5 },
  breakout: { speed: 0.5, defense: -0.5 },
  hybrid: { aerial: 0.5, demo: -0.5 },
  merc: { defense: 0.5, speed: -0.5 },
};

export function effectiveStats(stats: KickoffStats, body: KickoffCarBody | undefined): KickoffStats {
  const hitbox = body ? CAR_BODIES[body]?.hitbox : undefined;
  const traits = hitbox ? HITBOX_TRAITS[hitbox] : {};
  const result = { ...stats };
  for (const stat of KICKOFF_STATS) result[stat] += traits[stat] ?? 0;
  return result;
}

export const DECALS: Record<KickoffDecal, string> = {
  none: 'Unie',
  stripes: 'Bandes',
  flames: 'Flammes',
  checker: 'Damier',
  number: 'Numéro',
  wave: 'Vague',
};

const LEGACY_BODIES: Record<string, KickoffCarBody> = { fleche: 'dominus', bloc: 'fennec', raie: 'plank', chamois: 'merc' };

export function withCarDefaults(car: Omit<KickoffCar, 'decal'> & { body: string; decal?: string }): KickoffCar {
  const body = KICKOFF_CAR_BODIES.includes(car.body as KickoffCarBody) ? (car.body as KickoffCarBody) : (LEGACY_BODIES[car.body] ?? 'octane');
  const decal = KICKOFF_DECALS.includes(car.decal as KickoffDecal) ? (car.decal as KickoffDecal) : 'none';
  return { body, primary: car.primary, accent: car.accent, decal };
}

export const CAR_COLORS: readonly string[] = [
  '#38bdf8',
  '#22d3ee',
  '#34d399',
  '#a3e635',
  '#facc15',
  '#fb923c',
  '#f87171',
  '#f472b6',
  '#c084fc',
  '#818cf8',
  '#f8fafc',
  '#1e293b',
];

export const DEFAULT_CAR: KickoffCar = { body: 'octane', primary: '#38bdf8', accent: '#f8fafc', decal: 'stripes' };

export const REWARD_CAP_PER_PLACE = 50;
export const REWARD_BUDGET_PER_EDITION = 150;
export const DEFAULT_REWARDS: KickoffRewards = { champion: 50, finalist: 30, semifinalist: 15 };

export function statTotal(stats: KickoffStats): number {
  return KICKOFF_STATS.reduce((sum, stat) => sum + stats[stat], 0);
}

export function dominantStat(stats: KickoffStats): KickoffStat {
  return KICKOFF_STATS.reduce((best, stat) => (stats[stat] > stats[best] ? stat : best), KICKOFF_STATS[0]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseStats(raw: unknown): KickoffStats | null {
  if (!isRecord(raw)) return null;
  const stats = {} as KickoffStats;
  for (const stat of KICKOFF_STATS) {
    const value = raw[stat];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < STAT_MIN || value > STAT_MAX) return null;
    stats[stat] = value;
  }
  return statTotal(stats) === STAT_BUDGET ? stats : null;
}

export function parseCar(raw: unknown): KickoffCar | null {
  if (!isRecord(raw)) return null;
  const { body, primary, accent, decal = 'none' } = raw;
  if (typeof body !== 'string' || !KICKOFF_CAR_BODIES.includes(body as KickoffCarBody)) return null;
  if (typeof primary !== 'string' || !CAR_COLORS.includes(primary)) return null;
  if (typeof accent !== 'string' || !CAR_COLORS.includes(accent)) return null;
  if (typeof decal !== 'string' || !KICKOFF_DECALS.includes(decal as KickoffDecal)) return null;
  return { body: body as KickoffCarBody, primary, accent, decal: decal as KickoffDecal };
}

export function parseProfileInput(raw: unknown): KickoffProfileInput | null {
  if (!isRecord(raw)) return null;
  const stats = parseStats(raw.stats);
  const car = parseCar(raw.car);
  return stats && car ? { stats, car } : null;
}

function rewardAmount(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= REWARD_CAP_PER_PLACE ? raw : null;
}

export function rewardsTotal(rewards: KickoffRewards): number {
  return rewards.champion + rewards.finalist + 2 * rewards.semifinalist;
}

export function parseRewards(raw: unknown): KickoffRewards | null {
  if (!isRecord(raw)) return null;
  const champion = rewardAmount(raw.champion);
  const finalist = rewardAmount(raw.finalist);
  const semifinalist = rewardAmount(raw.semifinalist);
  if (champion === null || finalist === null || semifinalist === null) return null;
  const rewards = { champion, finalist, semifinalist };
  return rewardsTotal(rewards) <= REWARD_BUDGET_PER_EDITION ? rewards : null;
}

export const MAX_MATCH_HOURS = 4;
export const DEFAULT_FORMAT: KickoffFormatConfig = { bracketSize: 16, matchHours: [18, 21], swissBestOf: 3, bracketBestOf: 5, grandFinalReset: true, gameSeconds: 150 };
export const LEGACY_GAME_SECONDS: KickoffGameSeconds = 300;

export function parseBracketSize(raw: unknown): KickoffBracketSize | null {
  return KICKOFF_BRACKET_SIZES.includes(raw as KickoffBracketSize) ? (raw as KickoffBracketSize) : null;
}

export function parseBestOf(raw: unknown): KickoffBestOf | null {
  return KICKOFF_BEST_OFS.includes(raw as KickoffBestOf) ? (raw as KickoffBestOf) : null;
}

export const gameLengthLabel = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest}` : `${minutes} min`;
};

export function parseGameSeconds(raw: unknown): KickoffGameSeconds | null {
  return KICKOFF_GAME_SECONDS.includes(raw as KickoffGameSeconds) ? (raw as KickoffGameSeconds) : null;
}

const isHour = (raw: unknown): raw is number => typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 23;

export function parseMatchHours(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MATCH_HOURS || !raw.every(isHour)) return null;
  const hours = [...new Set(raw)].sort((left, right) => left - right);
  return hours.length === raw.length ? hours : null;
}

export function withFormatDefaults(raw: Partial<KickoffFormatConfig> & { roundHour?: number }): KickoffFormatConfig {
  return {
    bracketSize: parseBracketSize(raw.bracketSize) ?? DEFAULT_FORMAT.bracketSize,
    matchHours: parseMatchHours(raw.matchHours) ?? (isHour(raw.roundHour) ? [raw.roundHour] : DEFAULT_FORMAT.matchHours),
    swissBestOf: parseBestOf(raw.swissBestOf) ?? DEFAULT_FORMAT.swissBestOf,
    bracketBestOf: parseBestOf(raw.bracketBestOf) ?? DEFAULT_FORMAT.bracketBestOf,
    grandFinalReset: typeof raw.grandFinalReset === 'boolean' ? raw.grandFinalReset : DEFAULT_FORMAT.grandFinalReset,
    gameSeconds: parseGameSeconds(raw.gameSeconds) ?? DEFAULT_FORMAT.gameSeconds,
  };
}

export function editionFormatConfig(raw: KickoffFormatConfig): KickoffFormatConfig {
  return { ...raw, gameSeconds: parseGameSeconds(raw.gameSeconds) ?? LEGACY_GAME_SECONDS };
}

export const CHANNEL_DELETE_DAYS: readonly number[] = [0, 1, 3, 7, 14, 30];
export const DEFAULT_CHANNEL_SETTINGS: KickoffChannelSettings = { enabled: true, categoryId: null, archiveCategoryId: null, deleteAfterDays: 30 };

export const SNOWFLAKE = /^\d{17,20}$/;
const isOptionalSnowflake = (value: unknown): value is string | null => value === null || (typeof value === 'string' && SNOWFLAKE.test(value));

export function withChannelDefaults(raw: Partial<KickoffChannelSettings> | null | undefined): KickoffChannelSettings {
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_CHANNEL_SETTINGS.enabled,
    categoryId: isOptionalSnowflake(raw?.categoryId) ? raw.categoryId : null,
    archiveCategoryId: isOptionalSnowflake(raw?.archiveCategoryId) ? raw.archiveCategoryId : null,
    deleteAfterDays: CHANNEL_DELETE_DAYS.includes(raw?.deleteAfterDays as number) ? raw!.deleteAfterDays! : DEFAULT_CHANNEL_SETTINGS.deleteAfterDays,
  };
}

export function parseChannelSettingsPatch(raw: unknown, current: KickoffChannelSettings): KickoffChannelSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const patch = raw as Record<string, unknown>;
  const next = { ...current };
  if ('enabled' in patch) {
    if (typeof patch.enabled !== 'boolean') return null;
    next.enabled = patch.enabled;
  }
  for (const key of ['categoryId', 'archiveCategoryId'] as const) {
    if (!(key in patch)) continue;
    const value = patch[key];
    if (!isOptionalSnowflake(value)) return null;
    next[key] = value;
  }
  if ('deleteAfterDays' in patch) {
    if (!CHANNEL_DELETE_DAYS.includes(patch.deleteAfterDays as number)) return null;
    next.deleteAfterDays = patch.deleteAfterDays as number;
  }
  return next;
}

const LEGACY_BRACKET_SIZES: readonly KickoffBracketSize[] = [8, 16, 32];

export function legacyFormatConfig(raw: { bracketSize?: KickoffBracketSize; roundHour?: number }): KickoffFormatConfig {
  const bracketSize = LEGACY_BRACKET_SIZES.find(size => size === raw.bracketSize) ?? DEFAULT_FORMAT.bracketSize;
  return { ...withFormatDefaults(raw), bracketSize, gameSeconds: LEGACY_GAME_SECONDS };
}

export type LaunchInputError = 'startsAt' | 'bracketSize' | 'matchHours' | 'bestOf' | 'grandFinalReset' | 'gameSeconds' | 'rewards';

export function parseLaunchInput(raw: unknown, now: Date): { ok: true; input: KickoffLaunchInput } | { ok: false; field: LaunchInputError } {
  if (!isRecord(raw)) return { ok: false, field: 'startsAt' };
  const startsAt = typeof raw.startsAt === 'string' ? new Date(raw.startsAt) : null;
  if (!startsAt || Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= now.getTime()) return { ok: false, field: 'startsAt' };
  const bracketSize = parseBracketSize(raw.bracketSize);
  if (!bracketSize) return { ok: false, field: 'bracketSize' };
  const matchHours = parseMatchHours(raw.matchHours);
  if (!matchHours) return { ok: false, field: 'matchHours' };
  const swissBestOf = parseBestOf(raw.swissBestOf);
  const bracketBestOf = parseBestOf(raw.bracketBestOf);
  if (!swissBestOf || !bracketBestOf) return { ok: false, field: 'bestOf' };
  if (typeof raw.grandFinalReset !== 'boolean') return { ok: false, field: 'grandFinalReset' };
  const gameSeconds = parseGameSeconds(raw.gameSeconds);
  if (!gameSeconds) return { ok: false, field: 'gameSeconds' };
  const rewards = parseRewards(raw.rewards);
  if (!rewards) return { ok: false, field: 'rewards' };
  return { ok: true, input: { startsAt: startsAt.toISOString(), bracketSize, matchHours, swissBestOf, bracketBestOf, grandFinalReset: raw.grandFinalReset, gameSeconds, rewards } };
}
