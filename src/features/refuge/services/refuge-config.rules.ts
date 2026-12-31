import {
  PUBLIC_ECHO_MODES,
  REFUGE_ACTION_KEYS,
  REFUGE_ACTIVITY_BUTTON_KEYS,
  REFUGE_SECTION_IDS,
  REFUGE_TARGET_CHANNELS,
  type PublicEchoMode,
  type RefugeActionKey,
  type RefugeActionRule,
  type RefugeHighlights,
  type RefugeSectionSetting,
  type RefugeSettings,
} from '../refuge.types';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

export const DEFAULT_COOLDOWN_SECONDS = 300;
export const DEFAULT_DAILY_STREAK_MILESTONES = [7, 14, 30, 60, 100];
export const DEFAULT_HIGHLIGHT_COOLDOWN_SECONDS = 3600;

export const MAX_COOLDOWN_SECONDS = 7 * 24 * 3600;
export const MAX_MILESTONES = 20;
export const MAX_MILESTONE = 10_000;

export const RL_REFUGE_ACTION_KEYS: readonly RefugeActionKey[] = ['rl-rank', 'rl-leaderboard', 'rl-tournaments'];
const DISABLED_BY_DEFAULT: readonly RefugeActionKey[] = ['rl-tournaments'];

const DEFAULT_ECHO: Record<RefugeActionKey, PublicEchoMode> = {
  profile: 'always',
  balance: 'always',
  daily: 'milestone_only',
  roles: 'off',
  expedition: 'off',
  leaderboard: 'always',
  'rl-rank': 'always',
  'rl-leaderboard': 'always',
  'rl-tournaments': 'off',
};

export const SNOWFLAKE = /^\d{17,20}$/;

export function defaultRefugeSettings(env: NodeJS.ProcessEnv = process.env): RefugeSettings {
  const rlEnabled = isRocketLeagueEnabled(env);
  return {
    panelChannelId: null,
    sections: REFUGE_SECTION_IDS.map(id => ({ id, enabled: id === 'rocket-league' ? rlEnabled : true })),
    activityButtons: Object.fromEntries(REFUGE_ACTIVITY_BUTTON_KEYS.map(key => [key, true])) as RefugeSettings['activityButtons'],
    activityChannelId: null,
    rocketLeagueChannelId: null,
    collectionChannelId: null,
    challengesChannelId: null,
    actions: Object.fromEntries(
      REFUGE_ACTION_KEYS.map(key => [
        key,
        {
          enabled: !DISABLED_BY_DEFAULT.includes(key) && (rlEnabled || !RL_REFUGE_ACTION_KEYS.includes(key)),
          publicEcho: DEFAULT_ECHO[key],
          cooldownSeconds: DEFAULT_COOLDOWN_SECONDS,
        },
      ]),
    ) as RefugeSettings['actions'],
    contextualButtonsEnabled: true,
    ascensionRecordsEnabled: true,
    highlights: {
      enabled: true,
      rlRankUpEnabled: rlEnabled,
      leaderboardLeaderEnabled: true,
      dailyStreakEnabled: true,
      dailyStreakMilestones: [...DEFAULT_DAILY_STREAK_MILESTONES],
      highlightCooldownSeconds: DEFAULT_HIGHLIGHT_COOLDOWN_SECONDS,
    },
  };
}

export type ValidationResult = { ok: true; value: RefugeSettings } | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

class Checker {
  readonly errors: string[] = [];

  fail(path: string, message: string): undefined {
    this.errors.push(`${path} : ${message}`);
    return undefined;
  }

  record(path: string, value: unknown, allowedKeys: readonly string[]): Record<string, unknown> | undefined {
    if (!isRecord(value)) return this.fail(path, 'objet attendu');
    for (const key of Object.keys(value)) if (!allowedKeys.includes(key)) this.fail(`${path}.${key}`, 'champ inconnu');
    return value;
  }

  boolean(path: string, value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : this.fail(path, 'booléen attendu');
  }

  channel(path: string, value: unknown): string | null | undefined {
    if (value === null || value === '') return null;
    return typeof value === 'string' && SNOWFLAKE.test(value) ? value : this.fail(path, 'identifiant de salon Discord invalide');
  }


  integer(path: string, value: unknown, { min, max }: { min: number; max: number }): number | undefined {
    if (typeof value !== 'number' || !Number.isInteger(value)) return this.fail(path, 'nombre entier attendu');
    if (value < min || value > max) return this.fail(path, `entre ${min} et ${max}`);
    return value;
  }

  oneOf<T extends string>(path: string, value: unknown, allowed: readonly T[]): T | undefined {
    return allowed.includes(value as T) ? (value as T) : this.fail(path, `valeur attendue parmi ${allowed.join(', ')}`);
  }
}

const SETTINGS_KEYS = [
  'panelChannelId',
  'sections',
  'activityButtons',
  ...REFUGE_TARGET_CHANNELS,
  'actions',
  'contextualButtonsEnabled',
  'ascensionRecordsEnabled',
  'highlights',
] as const;
const RULE_KEYS = ['enabled', 'publicEcho', 'cooldownSeconds'] as const;
const HIGHLIGHT_KEYS = ['enabled', 'rlRankUpEnabled', 'leaderboardLeaderEnabled', 'dailyStreakEnabled', 'dailyStreakMilestones', 'highlightCooldownSeconds'] as const;
const HIGHLIGHT_SWITCHES = ['enabled', 'rlRankUpEnabled', 'leaderboardLeaderEnabled', 'dailyStreakEnabled'] as const;

function applySections(check: Checker, value: unknown, next: RefugeSettings): void {
  if (!Array.isArray(value)) { check.fail('sections', 'liste attendue'); return; }
  const sections = value.flatMap((entry, index) => {
    const path = `sections[${index}]`;
    const raw = check.record(path, entry, ['id', 'enabled']);
    if (!raw) return [];
    const id = check.oneOf(`${path}.id`, raw.id, REFUGE_SECTION_IDS);
    const enabled = check.boolean(`${path}.enabled`, raw.enabled);
    return id === undefined || enabled === undefined ? [] : [{ id, enabled }];
  });
  const ids = new Set(sections.map(section => section.id));
  if (sections.length !== value.length) return;
  if (ids.size !== sections.length) {
    check.fail('sections', `chaque section (${REFUGE_SECTION_IDS.join(', ')}) doit apparaître une fois au plus`);
    return;
  }
  next.sections = withMissingSections(sections, next.sections);
}

/** Une liste enregistrée avant l'ajout d'une section la reçoit à sa place par défaut, sans perdre l'ordre ni les interrupteurs choisis. */
function withMissingSections(sections: RefugeSectionSetting[], reference: readonly RefugeSectionSetting[]): RefugeSectionSetting[] {
  const merged = [...sections];
  const has = (id: RefugeSectionSetting['id']) => merged.some(entry => entry.id === id);
  reference.forEach((section, index) => {
    if (has(section.id)) return;
    const previous = reference.slice(0, index).reverse().find(entry => has(entry.id));
    merged.splice(previous ? merged.findIndex(entry => entry.id === previous.id) + 1 : 0, 0, { ...section });
  });
  return merged;
}

function applyActionRule(check: Checker, key: RefugeActionKey, value: unknown, rule: RefugeActionRule): RefugeActionRule {
  const path = `actions.${key}`;
  const raw = check.record(path, value, RULE_KEYS);
  if (!raw) return rule;
  const next = { ...rule };
  if ('enabled' in raw) next.enabled = check.boolean(`${path}.enabled`, raw.enabled) ?? rule.enabled;
  if ('publicEcho' in raw) next.publicEcho = check.oneOf(`${path}.publicEcho`, raw.publicEcho, PUBLIC_ECHO_MODES) ?? rule.publicEcho;
  if ('cooldownSeconds' in raw) next.cooldownSeconds = check.integer(`${path}.cooldownSeconds`, raw.cooldownSeconds, { min: 0, max: MAX_COOLDOWN_SECONDS }) ?? rule.cooldownSeconds;
  return next;
}

function milestones(check: Checker, value: unknown): number[] | undefined {
  const path = 'highlights.dailyStreakMilestones';
  if (!Array.isArray(value)) return check.fail(path, 'liste attendue');
  if (value.length > MAX_MILESTONES) return check.fail(path, `${MAX_MILESTONES} paliers au plus`);
  const parsed = value.map((entry, index) => check.integer(`${path}[${index}]`, entry, { min: 1, max: MAX_MILESTONE }));
  if (parsed.some(entry => entry === undefined)) return undefined;
  return [...new Set(parsed as number[])].sort((a, b) => a - b);
}

function applyHighlights(check: Checker, value: unknown, current: RefugeHighlights): RefugeHighlights {
  const raw = check.record('highlights', value, HIGHLIGHT_KEYS);
  if (!raw) return current;
  const next = { ...current };
  for (const key of HIGHLIGHT_SWITCHES) if (key in raw) next[key] = check.boolean(`highlights.${key}`, raw[key]) ?? current[key];
  if ('dailyStreakMilestones' in raw) next.dailyStreakMilestones = milestones(check, raw.dailyStreakMilestones) ?? current.dailyStreakMilestones;
  if ('highlightCooldownSeconds' in raw) {
    next.highlightCooldownSeconds = check.integer('highlights.highlightCooldownSeconds', raw.highlightCooldownSeconds, { min: 0, max: MAX_COOLDOWN_SECONDS }) ?? current.highlightCooldownSeconds;
  }
  return next;
}

export function applySettingsPatch(current: RefugeSettings, patch: unknown): ValidationResult {
  const check = new Checker();
  const raw = check.record('config', patch, SETTINGS_KEYS);
  if (!raw) return { ok: false, errors: check.errors };

  const next: RefugeSettings = structuredClone(current);
  if ('panelChannelId' in raw) next.panelChannelId = check.channel('panelChannelId', raw.panelChannelId) ?? null;
  for (const key of REFUGE_TARGET_CHANNELS) if (key in raw) next[key] = check.channel(key, raw[key]) ?? null;
  if ('sections' in raw) applySections(check, raw.sections, next);
  if ('activityButtons' in raw) {
    const buttons = check.record('activityButtons', raw.activityButtons, REFUGE_ACTIVITY_BUTTON_KEYS);
    for (const key of REFUGE_ACTIVITY_BUTTON_KEYS) {
      if (buttons && key in buttons) next.activityButtons[key] = check.boolean(`activityButtons.${key}`, buttons[key]) ?? current.activityButtons[key];
    }
  }
  if ('actions' in raw) {
    const actions = check.record('actions', raw.actions, REFUGE_ACTION_KEYS);
    for (const key of REFUGE_ACTION_KEYS) if (actions && key in actions) next.actions[key] = applyActionRule(check, key, actions[key], current.actions[key]);
  }
  if ('contextualButtonsEnabled' in raw) next.contextualButtonsEnabled = check.boolean('contextualButtonsEnabled', raw.contextualButtonsEnabled) ?? current.contextualButtonsEnabled;
  if ('ascensionRecordsEnabled' in raw) next.ascensionRecordsEnabled = check.boolean('ascensionRecordsEnabled', raw.ascensionRecordsEnabled) ?? current.ascensionRecordsEnabled;
  if ('highlights' in raw) next.highlights = applyHighlights(check, raw.highlights, current.highlights);

  return check.errors.length ? { ok: false, errors: check.errors } : { ok: true, value: next };
}

/** Relit un document stocké : une valeur devenue invalide retombe sur son défaut au lieu de bloquer tout le panneau. */
export function normalizeStoredSettings(stored: unknown): RefugeSettings {
  const settings = defaultRefugeSettings();
  if (!isRecord(stored)) return settings;
  for (const key of SETTINGS_KEYS) {
    if (!(key in stored) || stored[key] === undefined) continue;
    const result = applySettingsPatch(settings, { [key]: stored[key] });
    if (result.ok) Object.assign(settings, result.value);
  }
  return settings;
}
