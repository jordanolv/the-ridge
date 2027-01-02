import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { toComponents, toFiles, type PanelContent, type PanelMessages, type PanelPostOptions } from '../../../shared/discord/panel-messages';
import {
  DEFAULT_GAMES_HUB_SETTINGS,
  EMPTY_GAMES_HUB_NAMES,
  EMPTY_GAMES_HUB_PANEL,
  type GamesHubConfig,
  type GamesHubNameState,
  type GamesHubPanelState,
  type GamesHubSettings,
} from '../games-hub.types';
import type { HubChannelMessages, HubMessage } from '../services/games-hub-cleanup.service';
import type { GamesHubConfigStore } from '../services/games-hub-config.service';
import type { GamesHubPanelData } from '../services/games-hub-panel.view';

export const HUB_CHANNEL = '111111111111111111';
export const OTHER_CHANNEL = '222222222222222222';
export const DAY_MS = 24 * 60 * 60 * 1000;

export const discordError = (code: number, status = 400) =>
  new DiscordAPIError({ code, message: 'refusé' }, code, status, 'DELETE', 'https://discord.com/api/v10/channels/1/messages', { body: {} });

export const missingPermissions = () => discordError(RESTJSONErrorCodes.MissingPermissions, 403);
export const unknownMessage = () => discordError(RESTJSONErrorCodes.UnknownMessage, 404);

export class MemoryGamesHubStore implements GamesHubConfigStore {
  readonly docs = new Map<string, GamesHubConfig>();

  async find(guildId: string) {
    const doc = this.docs.get(guildId);
    return doc ? structuredClone(doc) : null;
  }

  async saveSettings(guildId: string, settings: GamesHubSettings) {
    const doc = this.docs.get(guildId) ?? this.empty(guildId);
    this.docs.set(guildId, { ...doc, settings: { ...settings } });
  }

  async savePanel(guildId: string, panel: GamesHubPanelState) {
    const doc = this.docs.get(guildId) ?? this.empty(guildId);
    this.docs.set(guildId, { ...doc, panel: { ...panel } });
  }

  async saveNames(guildId: string, names: GamesHubNameState) {
    const doc = this.docs.get(guildId) ?? this.empty(guildId);
    this.docs.set(guildId, { ...doc, names: { ...names } });
  }

  private empty(guildId: string): GamesHubConfig {
    return { guildId, settings: { ...DEFAULT_GAMES_HUB_SETTINGS }, panel: { ...EMPTY_GAMES_HUB_PANEL }, names: { ...EMPTY_GAMES_HUB_NAMES } };
  }

  async guildsWithChannel() {
    return [...this.docs.values()].filter(doc => doc.settings.channelId).map(doc => doc.guildId);
  }
}

const bodyOf = (panel: PanelContent) => JSON.stringify(toComponents(panel).map(container => container.toJSON()));
const fileNames = (panel: PanelContent) => toFiles(panel).map(file => file.name);

export class FakePanelMessages implements PanelMessages {
  readonly messages = new Map<string, { channelId: string; body: string; files: string[]; options?: PanelPostOptions }>();
  readonly log: string[] = [];
  private ids = 0;

  async post(channelId: string, panel: PanelContent, options?: PanelPostOptions) {
    const id = String(900_000 + ++this.ids);
    this.messages.set(id, { channelId, body: bodyOf(panel), files: fileNames(panel), options });
    this.log.push(`post:${channelId}`);
    return id;
  }

  async edit(channelId: string, messageId: string, panel: PanelContent) {
    this.log.push(`edit:${channelId}`);
    const message = this.messages.get(messageId);
    if (!message || message.channelId !== channelId) return false;
    message.body = bodyOf(panel);
    const files = fileNames(panel);
    if (files.length) message.files = files;
    return true;
  }

  async delete(channelId: string, messageId: string) {
    this.log.push(`delete:${channelId}`);
    this.messages.delete(messageId);
  }

  inChannel(channelId: string) {
    return [...this.messages.entries()].filter(([, message]) => message.channelId === channelId);
  }
}

/** Salon simulé : ids croissants dans l'ordre de publication, comme les snowflakes. */
export class FakeHubChannel implements HubChannelMessages {
  readonly messages: HubMessage[] = [];
  readonly calls: string[] = [];
  bulkSizes: number[] = [];
  failBulk: unknown = null;
  failList: unknown = null;
  failDelete = new Map<string, unknown>();
  private seq = 1000;

  add(ageMs: number, now: number, options: { pinned?: boolean; id?: string } = {}): string {
    const id = options.id ?? String(++this.seq);
    this.messages.push({ id, createdTimestamp: now - ageMs, pinned: options.pinned ?? false });
    return id;
  }

  ids() {
    return this.messages.map(message => message.id);
  }

  async list(_channelId: string, before?: string) {
    this.calls.push(`list:${before ?? ''}`);
    if (this.failList) throw this.failList;
    const sorted = [...this.messages].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)));
    const start = before ? sorted.findIndex(message => message.id === before) + 1 : 0;
    return sorted.slice(start, start + 100);
  }

  async bulkDelete(_channelId: string, ids: string[]) {
    this.calls.push(`bulk:${ids.length}`);
    if (ids.length < 2 || ids.length > 100) throw new Error(`bulkDelete accepte 2 à 100 messages (${ids.length})`);
    if (this.failBulk) throw this.failBulk;
    this.bulkSizes.push(ids.length);
    this.remove(ids);
  }

  async deleteOne(_channelId: string, id: string) {
    this.calls.push(`delete:${id}`);
    const failure = this.failDelete.get(id);
    if (failure) throw failure;
    if (!this.messages.some(message => message.id === id)) throw unknownMessage();
    this.remove([id]);
  }

  private remove(ids: string[]) {
    const gone = new Set(ids);
    for (let i = this.messages.length - 1; i >= 0; i--) if (gone.has(this.messages[i].id)) this.messages.splice(i, 1);
  }
}

export function samplePanelData(overrides: Partial<GamesHubPanelData> = {}): GamesHubPanelData {
  return {
    today: '2026-12-16',
    week: [
      { date: '2026-12-14', game: 'bingo' },
      { date: '2026-12-15', game: 'enigme' },
      { date: '2026-12-16', game: 'justePrix' },
      { date: '2026-12-17', game: 'avalanche' },
      { date: '2026-12-18', game: 'bingo' },
      { date: '2026-12-19', game: null },
      { date: '2026-12-20', game: 'enigme' },
    ],
    gameHours: { bingo: '12h', justePrix: '12h', avalanche: "inscriptions jusqu'à 13h", enigme: '12h' },
    quiz: { enabled: true, postHour: 13, revealHour: 22 },
    ...overrides,
  };
}

/** Tous les textes affichés d'un message Components V2. */
export function textsOf(component: { toJSON(): unknown }): string {
  const texts: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      if (typeof record.content === 'string') texts.push(record.content);
      if (typeof record.label === 'string') texts.push(record.label);
      Object.values(record).forEach(walk);
    }
  };
  walk(component.toJSON());
  return texts.join('\n');
}

export function buttonsOf(component: { toJSON(): unknown }): { custom_id: string; label: string }[] {
  const buttons: { custom_id: string; label: string }[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      if (record.type === 2) buttons.push(record as unknown as { custom_id: string; label: string });
      Object.values(record).forEach(walk);
    }
  };
  walk(component.toJSON());
  return buttons;
}
