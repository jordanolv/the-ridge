import { createHash } from 'node:crypto';
import type { ContainerBuilder } from 'discord.js';
import { toComponents, type PanelContent, type PanelFile, type PanelMessages } from '../../../shared/discord/panel-messages';
import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import { EMPTY_GAMES_HUB_PANEL, type GamesHubConfig } from '../games-hub.types';
import type { CleanupReport, GamesHubCleanupService } from './games-hub-cleanup.service';
import type { GamesHubConfigService } from './games-hub-config.service';
import { gamesHubPanel, type GamesHubPanelData } from './games-hub-panel.view';

export interface GamesHubPanelDeps {
  config: Pick<GamesHubConfigService, 'load' | 'savePanel' | 'guildsWithChannel'>;
  messages: PanelMessages;
  cleanup: Pick<GamesHubCleanupService, 'clean'>;
  persistentMessages: (guildId: string) => Promise<string[]>;
  exclusive?: <T>(task: () => Promise<T>) => Promise<T>;
  data: () => Promise<GamesHubPanelData>;
  render?: (data: GamesHubPanelData, banner: PanelFile | null) => ContainerBuilder;
  banner?: () => PanelFile | null;
  canAttachFiles?: (guildId: string, channelId: string) => boolean;
}

export type PanelOutcome = 'created' | 'updated' | 'moved';
export type PanelSyncOutcome = 'unchanged' | 'updated' | 'cleared';

export interface GamesHubPanelStatus {
  configuredChannelId: string | null;
  published: boolean;
  channelId: string | null;
  messageId: string | null;
}

export interface CleanNowResult {
  cleanup: CleanupReport;
  panel: PanelOutcome;
}

export type MidnightResult =
  | { outcome: 'not-configured' }
  | { outcome: 'cleaned'; cleanup: CleanupReport; panel: PanelOutcome }
  | { outcome: 'cleanup-skipped'; error: unknown; panel: PanelSyncOutcome }
  | { outcome: 'refreshed'; panel: PanelSyncOutcome };

export interface PanelSyncFailure {
  guildId: string;
  error: unknown;
}

export class GamesHubNotConfiguredError extends Error {
  constructor() {
    super('Aucun salon n’est choisi pour les jeux.');
  }
}

const signatureOf = (panel: PanelContent) =>
  createHash('sha1')
    .update(JSON.stringify(toComponents(panel).map(container => container.toJSON())))
    .digest('hex');

export class GamesHubPanelService {
  private readonly queue = new KeyedQueue();
  private readonly render: (data: GamesHubPanelData, banner: PanelFile | null) => ContainerBuilder;

  constructor(private readonly deps: GamesHubPanelDeps) {
    this.render = deps.render ?? gamesHubPanel;
  }

  publishOrUpdatePanel(guildId: string): Promise<PanelOutcome> {
    return this.queue.run(guildId, async () => this.publish(await this.deps.config.load(guildId)));
  }

  removePanel(guildId: string): Promise<boolean> {
    return this.queue.run(guildId, async () => {
      const { panel } = await this.deps.config.load(guildId);
      if (!panel.messageId || !panel.channelId) return false;
      await this.deps.messages.delete(panel.channelId, panel.messageId);
      await this.deps.config.savePanel(guildId, { ...EMPTY_GAMES_HUB_PANEL });
      return true;
    });
  }

  cleanNow(guildId: string): Promise<CleanNowResult> {
    return this.queue.run(guildId, async () => {
      const config = await this.deps.config.load(guildId);
      const channelId = config.settings.channelId;
      if (!channelId) throw new GamesHubNotConfiguredError();
      const cleanup = await this.cleanProtected(channelId, config);
      return { cleanup, panel: await this.publish(await this.deps.config.load(guildId)) };
    });
  }

  runMidnight(guildId: string): Promise<MidnightResult> {
    return this.queue.run(guildId, async (): Promise<MidnightResult> => {
      const config = await this.deps.config.load(guildId);
      const channelId = config.settings.channelId;
      if (!channelId) return { outcome: 'not-configured' };
      if (!config.settings.midnightCleanupEnabled) return { outcome: 'refreshed', panel: await this.syncInPlace(config) };
      let cleanup: CleanupReport;
      try {
        cleanup = await this.cleanProtected(channelId, config);
      } catch (error) {
        return { outcome: 'cleanup-skipped', error, panel: await this.syncInPlace(config) };
      }
      return { outcome: 'cleaned', cleanup, panel: await this.publish(await this.deps.config.load(guildId)) };
    });
  }

  async syncPublishedPanels(): Promise<PanelSyncFailure[]> {
    const failures: PanelSyncFailure[] = [];
    for (const guildId of await this.deps.config.guildsWithChannel()) {
      await this.queue
        .run(guildId, async () => this.syncInPlace(await this.deps.config.load(guildId)))
        .catch(error => failures.push({ guildId, error }));
    }
    return failures;
  }

  async status(guildId: string, config?: GamesHubConfig): Promise<GamesHubPanelStatus> {
    const { settings, panel } = config ?? (await this.deps.config.load(guildId));
    const published = Boolean(panel.messageId && panel.channelId);
    return {
      configuredChannelId: settings.channelId,
      published,
      channelId: published ? panel.channelId : null,
      messageId: published ? panel.messageId : null,
    };
  }

  private cleanProtected(channelId: string, config: GamesHubConfig): Promise<CleanupReport> {
    const exclusive = this.deps.exclusive ?? (task => task());
    return exclusive(async () => this.deps.cleanup.clean(channelId, await this.protectedIds(config)));
  }

  private async protectedIds({ guildId, panel }: GamesHubConfig): Promise<string[]> {
    const others = await this.deps.persistentMessages(guildId);
    return panel.messageId ? [panel.messageId, ...others] : others;
  }

  private async publish({ guildId, settings, panel: current }: GamesHubConfig): Promise<PanelOutcome> {
    const channelId = settings.channelId;
    if (!channelId) throw new GamesHubNotConfiguredError();
    const panel = await this.panelFor(guildId, channelId);
    const signature = signatureOf(panel);

    if (current.messageId && current.channelId === channelId && (await this.deps.messages.edit(channelId, current.messageId, panel))) {
      await this.deps.config.savePanel(guildId, { channelId, messageId: current.messageId, signature });
      return 'updated';
    }

    const moved = Boolean(current.messageId && current.channelId && current.channelId !== channelId);
    if (moved) {
      await this.deps.messages.delete(current.channelId!, current.messageId!);
      await this.deps.config.savePanel(guildId, { ...EMPTY_GAMES_HUB_PANEL });
    }
    const messageId = await this.deps.messages.post(channelId, panel, { allowedMentions: { parse: [] } });
    await this.deps.config.savePanel(guildId, { channelId, messageId, signature });
    return moved ? 'moved' : 'created';
  }

  private async syncInPlace({ guildId, settings, panel: current }: GamesHubConfig): Promise<PanelSyncOutcome> {
    if (!current.messageId || !current.channelId || current.channelId !== settings.channelId) return 'unchanged';
    const panel = await this.panelFor(guildId, current.channelId);
    const signature = signatureOf(panel);
    if (current.signature === signature) return 'unchanged';
    if (await this.deps.messages.edit(current.channelId, current.messageId, panel)) {
      await this.deps.config.savePanel(guildId, { ...current, signature });
      return 'updated';
    }
    await this.deps.config.savePanel(guildId, { ...EMPTY_GAMES_HUB_PANEL });
    return 'cleared';
  }

  private async panelFor(guildId: string, channelId: string): Promise<PanelContent> {
    const banner = this.deps.canAttachFiles?.(guildId, channelId) ? (this.deps.banner?.() ?? null) : null;
    const container = this.render(await this.deps.data(), banner);
    return banner ? { containers: [container], files: [banner] } : container;
  }
}
