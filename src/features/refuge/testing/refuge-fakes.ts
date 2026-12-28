import { toComponents, toFiles, type PanelContent, type PanelPostOptions } from '../../../shared/discord/panel-messages';
import type { RefugePanelState, RefugeSettings } from '../refuge.types';
import type { RefugeConfigStore, StoredRefugeConfig } from '../services/refuge-config.service';
import type { RefugePanelMessages } from '../services/refuge-panel.service';

export class MemoryRefugeStore implements RefugeConfigStore {
  readonly docs = new Map<string, StoredRefugeConfig>();

  async find(guildId: string) {
    const doc = this.docs.get(guildId);
    return doc ? structuredClone(doc) : null;
  }

  async saveSettings(guildId: string, settings: RefugeSettings) {
    const doc = this.docs.get(guildId);
    this.docs.set(guildId, { guildId, settings: structuredClone(settings), panel: doc?.panel ?? { channelId: null, messageId: null, signature: null } });
  }

  async savePanel(guildId: string, panel: RefugePanelState) {
    const doc = this.docs.get(guildId);
    this.docs.set(guildId, { guildId, settings: doc?.settings ?? {}, panel: { ...panel } });
  }

  async guildsWithPanel() {
    return [...this.docs.values()].filter(doc => doc.panel.messageId).map(doc => doc.guildId);
  }
}

const bodyOf = (panel: PanelContent) => JSON.stringify(toComponents(panel).map(container => container.toJSON()));
const fileNames = (panel: PanelContent) => toFiles(panel).map(file => file.name);

export class FakePanelMessages implements RefugePanelMessages {
  readonly messages = new Map<string, { channelId: string; body: string; files: string[] }>();
  readonly log: string[] = [];
  readonly lockedChannels = new Set<string>();
  readonly postOptions: (PanelPostOptions | undefined)[] = [];
  private ids = 0;

  async post(channelId: string, panel: PanelContent, options?: PanelPostOptions) {
    await new Promise(resolve => setImmediate(resolve));
    if (this.lockedChannels.has(channelId)) throw new Error('Missing Access');
    const id = `m${++this.ids}`;
    this.messages.set(id, { channelId, body: bodyOf(panel), files: fileNames(panel) });
    this.postOptions.push(options);
    this.log.push(`post:${channelId}`);
    return id;
  }

  async edit(channelId: string, messageId: string, panel: PanelContent) {
    await new Promise(resolve => setImmediate(resolve));
    this.log.push(`edit:${channelId}`);
    if (this.lockedChannels.has(channelId)) throw new Error('Missing Access');
    const message = this.messages.get(messageId);
    if (!message || message.channelId !== channelId) return false;
    message.body = bodyOf(panel);
    message.files = fileNames(panel);
    return true;
  }

  async delete(channelId: string, messageId: string) {
    this.log.push(`delete:${channelId}`);
    if (this.lockedChannels.has(channelId)) throw new Error('Missing Access');
    this.messages.delete(messageId);
  }

  inChannel(channelId: string) {
    return [...this.messages.values()].filter(message => message.channelId === channelId);
  }
}

export const CHANNEL_A = '111111111111111111';
export const CHANNEL_B = '222222222222222222';
export const CHANNEL_RL = '333333333333333333';
