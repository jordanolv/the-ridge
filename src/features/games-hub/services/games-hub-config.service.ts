import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import { CHANNEL_NAME_MAX_LENGTH, GAME_PLACEHOLDER, hasInvisibleCharacters, sanitizeChannelName } from './games-hub-channel-name.format';
import {
  DEFAULT_GAMES_HUB_SETTINGS,
  EMPTY_GAMES_HUB_NAMES,
  EMPTY_GAMES_HUB_PANEL,
  type GamesHubConfig,
  type GamesHubNameState,
  type GamesHubPanelState,
  type GamesHubSettings,
} from '../games-hub.types';

export interface GamesHubConfigStore {
  find(guildId: string): Promise<GamesHubConfig | null>;
  saveSettings(guildId: string, settings: GamesHubSettings): Promise<void>;
  savePanel(guildId: string, panel: GamesHubPanelState): Promise<void>;
  saveNames(guildId: string, names: GamesHubNameState): Promise<void>;
  guildsWithChannel(): Promise<string[]>;
}

export const SNOWFLAKE = /^\d{17,20}$/;

export class GamesHubConfigValidationError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' · '));
  }
}

const PATCHABLE: (keyof GamesHubSettings)[] = ['channelId', 'midnightCleanupEnabled', 'dynamicNameEnabled', 'idleName', 'nameTemplate'];

export type SettingsChangedListener = (guildId: string, before: GamesHubSettings, after: GamesHubSettings) => unknown;

function channelNameError(key: 'idleName' | 'nameTemplate', value: unknown): string | null {
  if (typeof value !== 'string') return `${key} : texte attendu`;
  if (hasInvisibleCharacters(value)) return `${key} : caractères de contrôle ou de direction du texte interdits`;
  if (key === 'idleName' && value.trim() === '') return null;
  if (!sanitizeChannelName(value)) return `${key} : nom de salon vide`;
  if (value.trim().length > CHANNEL_NAME_MAX_LENGTH) return `${key} : ${CHANNEL_NAME_MAX_LENGTH} caractères maximum`;
  if (key === 'nameTemplate' && !value.includes(GAME_PLACEHOLDER)) return `nameTemplate : doit contenir ${GAME_PLACEHOLDER}`;
  return null;
}

export function applyGamesHubPatch(current: GamesHubSettings, patch: unknown): GamesHubSettings {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new GamesHubConfigValidationError(['Le corps de la requête doit être un objet.']);
  }
  const errors: string[] = [];
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (!PATCHABLE.includes(key as keyof GamesHubSettings)) {
      errors.push(`Champ inconnu : ${key}`);
      continue;
    }
    if (key === 'channelId') {
      if (value === null || value === '') next.channelId = null;
      else if (typeof value === 'string' && SNOWFLAKE.test(value)) next.channelId = value;
      else errors.push('channelId : identifiant de salon Discord invalide');
    } else if (key === 'idleName' || key === 'nameTemplate') {
      const error = channelNameError(key, value);
      if (error) errors.push(error);
      else next[key] = (value as string).trim();
    } else if (typeof value === 'boolean') {
      next[key as 'midnightCleanupEnabled' | 'dynamicNameEnabled'] = value;
    } else {
      errors.push(`${key} : booléen attendu`);
    }
  }
  if (errors.length) throw new GamesHubConfigValidationError(errors);
  return next;
}

export class GamesHubConfigService {
  private readonly writes = new KeyedQueue();
  private readonly listeners: SettingsChangedListener[] = [];

  constructor(private readonly store: GamesHubConfigStore) {}

  async load(guildId: string): Promise<GamesHubConfig> {
    const stored = await this.store.find(guildId);
    return {
      guildId,
      settings: { ...DEFAULT_GAMES_HUB_SETTINGS, ...stored?.settings },
      panel: { ...EMPTY_GAMES_HUB_PANEL, ...stored?.panel },
      names: { ...EMPTY_GAMES_HUB_NAMES, ...stored?.names },
    };
  }

  onSettingsChanged(listener: SettingsChangedListener): void {
    this.listeners.push(listener);
  }

  async update(guildId: string, patch: unknown): Promise<GamesHubConfig> {
    const { before, after } = await this.writes.run(guildId, async () => {
      const current = await this.load(guildId);
      const settings = applyGamesHubPatch(current.settings, patch);
      await this.store.saveSettings(guildId, settings);
      return { before: current.settings, after: { ...current, settings } };
    });
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(guildId, before, after.settings))
        .catch(() => {});
    }
    return after;
  }

  saveNames(guildId: string, names: GamesHubNameState): Promise<void> {
    return this.store.saveNames(guildId, names);
  }

  savePanel(guildId: string, panel: GamesHubPanelState): Promise<void> {
    return this.store.savePanel(guildId, panel);
  }

  guildsWithChannel(): Promise<string[]> {
    return this.store.guildsWithChannel();
  }
}
