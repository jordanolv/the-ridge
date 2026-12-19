import { createHash } from 'node:crypto';
import type { ContainerBuilder } from 'discord.js';
import { EMPTY_PANEL_STATE, type RefugeConfig, type RefugeSettings } from '../refuge.types';
import type { RefugeConfigService } from './refuge-config.service';

export interface RefugePanelMessages {
  post(channelId: string, panel: ContainerBuilder): Promise<string>;
  /** Faux si le message n'existe plus. */
  edit(channelId: string, messageId: string, panel: ContainerBuilder): Promise<boolean>;
  delete(channelId: string, messageId: string): Promise<void>;
}

export interface RefugePanelDeps {
  config: Pick<RefugeConfigService, 'load' | 'savePanel' | 'guildsWithPanel'>;
  messages: RefugePanelMessages;
  render: (settings: RefugeSettings) => ContainerBuilder;
}

export type PanelOutcome = 'created' | 'updated' | 'moved';
export type PanelSyncOutcome = 'unchanged' | 'updated' | 'cleared';

export interface RefugePanelStatus {
  configuredChannelId: string | null;
  published: boolean;
  channelId: string | null;
  messageId: string | null;
  upToDate: boolean;
}

export interface PanelSyncFailure {
  guildId: string;
  error: unknown;
}

export class RefugePanelNotConfiguredError extends Error {
  constructor() {
    super('Aucun salon n’est choisi pour le panneau du Refuge.');
  }
}

const signatureOf = (panel: ContainerBuilder) => createHash('sha1').update(JSON.stringify(panel.toJSON())).digest('hex');

export class RefugePanelService {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: RefugePanelDeps) {}

  publishOrUpdatePanel(guildId: string): Promise<PanelOutcome> {
    return this.oneAtATime(guildId, async () => {
      const { settings, panel: current } = await this.deps.config.load(guildId);
      const channelId = settings.panelChannelId;
      if (!channelId) throw new RefugePanelNotConfiguredError();
      const panel = this.deps.render(settings);
      const signature = signatureOf(panel);

      if (current.messageId && current.channelId === channelId && (await this.deps.messages.edit(channelId, current.messageId, panel))) {
        await this.deps.config.savePanel(guildId, { channelId, messageId: current.messageId, signature });
        return 'updated';
      }

      const moved = Boolean(current.messageId && current.channelId && current.channelId !== channelId);
      if (moved) {
        await this.deps.messages.delete(current.channelId!, current.messageId!);
        await this.deps.config.savePanel(guildId, { ...EMPTY_PANEL_STATE });
      }
      const messageId = await this.deps.messages.post(channelId, panel);
      await this.deps.config.savePanel(guildId, { channelId, messageId, signature });
      return moved ? 'moved' : 'created';
    });
  }

  removePanel(guildId: string): Promise<boolean> {
    return this.oneAtATime(guildId, async () => {
      const { panel } = await this.deps.config.load(guildId);
      if (!panel.messageId || !panel.channelId) return false;
      await this.deps.messages.delete(panel.channelId, panel.messageId);
      await this.deps.config.savePanel(guildId, { ...EMPTY_PANEL_STATE });
      return true;
    });
  }

  /** Au démarrage : met à jour en place un panneau dont le rendu a changé, oublie celui supprimé à la main sans le reposter. */
  async syncPublishedPanels(): Promise<PanelSyncFailure[]> {
    const failures: PanelSyncFailure[] = [];
    for (const guildId of await this.deps.config.guildsWithPanel()) {
      await this.oneAtATime(guildId, () => this.syncInPlace(guildId)).catch(error => failures.push({ guildId, error }));
    }
    return failures;
  }

  async status(guildId: string, config?: RefugeConfig): Promise<RefugePanelStatus> {
    const { settings, panel } = config ?? (await this.deps.config.load(guildId));
    const published = Boolean(panel.messageId && panel.channelId);
    return {
      configuredChannelId: settings.panelChannelId,
      published,
      channelId: published ? panel.channelId : null,
      messageId: published ? panel.messageId : null,
      upToDate: published && panel.channelId === settings.panelChannelId && panel.signature === this.signatureFor(settings),
    };
  }

  private async syncInPlace(guildId: string): Promise<PanelSyncOutcome> {
    const { settings, panel: current } = await this.deps.config.load(guildId);
    if (!current.messageId || !current.channelId) return 'unchanged';
    const panel = this.deps.render(settings);
    const signature = signatureOf(panel);
    if (current.signature === signature) return 'unchanged';
    if (await this.deps.messages.edit(current.channelId, current.messageId, panel)) {
      await this.deps.config.savePanel(guildId, { ...current, signature });
      return 'updated';
    }
    await this.deps.config.savePanel(guildId, { ...EMPTY_PANEL_STATE });
    return 'cleared';
  }

  private signatureFor(settings: RefugeSettings): string | null {
    try {
      return signatureOf(this.deps.render(settings));
    } catch {
      return null;
    }
  }

  private oneAtATime<T>(guildId: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(guildId) ?? Promise.resolve()).catch(() => undefined).then(task);
    this.queues.set(guildId, next);
    return next;
  }
}
