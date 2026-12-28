import { createHash } from 'node:crypto';
import { toComponents, type PanelContent, type PanelPostOptions } from '../../../shared/discord/panel-messages';
import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import { EMPTY_PANEL_STATE, type RefugeConfig, type RefugeSettings } from '../refuge.types';
import type { RefugeConfigService } from './refuge-config.service';

export interface RefugePanelMessages {
  post(channelId: string, panel: PanelContent, options?: PanelPostOptions): Promise<string>;
  /** Faux si le message n'existe plus. */
  edit(channelId: string, messageId: string, panel: PanelContent): Promise<boolean>;
  delete(channelId: string, messageId: string): Promise<void>;
}

export interface RefugePanelDeps {
  config: Pick<RefugeConfigService, 'load' | 'savePanel' | 'guildsWithPanel'>;
  messages: RefugePanelMessages;
  render: (settings: RefugeSettings, guildId: string) => PanelContent | Promise<PanelContent>;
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

const NO_MENTIONS: PanelPostOptions = { allowedMentions: { parse: [] } };

const signatureOf = (panel: PanelContent) =>
  createHash('sha1')
    .update(JSON.stringify(toComponents(panel).map(container => container.toJSON())))
    .digest('hex');

export class RefugePanelService {
  private readonly queue = new KeyedQueue();

  constructor(private readonly deps: RefugePanelDeps) {}

  publishOrUpdatePanel(guildId: string): Promise<PanelOutcome> {
    return this.queue.run(guildId, async () => {
      const { settings, panel: current } = await this.deps.config.load(guildId);
      const channelId = settings.panelChannelId;
      if (!channelId) throw new RefugePanelNotConfiguredError();
      const panel = await this.deps.render(settings, guildId);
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
      const messageId = await this.deps.messages.post(channelId, panel, NO_MENTIONS);
      await this.deps.config.savePanel(guildId, { channelId, messageId, signature });
      return moved ? 'moved' : 'created';
    });
  }

  removePanel(guildId: string): Promise<boolean> {
    return this.queue.run(guildId, async () => {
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
      await this.queue.run(guildId, () => this.syncInPlace(guildId)).catch(error => failures.push({ guildId, error }));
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
      upToDate: published && panel.channelId === settings.panelChannelId && panel.signature === (await this.signatureFor(settings, guildId)),
    };
  }

  private async syncInPlace(guildId: string): Promise<PanelSyncOutcome> {
    const { settings, panel: current } = await this.deps.config.load(guildId);
    if (!current.messageId || !current.channelId) return 'unchanged';
    const panel = await this.deps.render(settings, guildId);
    const signature = signatureOf(panel);
    if (current.signature === signature) return 'unchanged';
    if (await this.deps.messages.edit(current.channelId, current.messageId, panel)) {
      await this.deps.config.savePanel(guildId, { ...current, signature });
      return 'updated';
    }
    await this.deps.config.savePanel(guildId, { ...EMPTY_PANEL_STATE });
    return 'cleared';
  }

  private async signatureFor(settings: RefugeSettings, guildId: string): Promise<string | null> {
    try {
      return signatureOf(await this.deps.render(settings, guildId));
    } catch {
      return null;
    }
  }
}
