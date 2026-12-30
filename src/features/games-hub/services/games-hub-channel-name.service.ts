import type { ChannelRenameQueue } from '../../../shared/discord/channel-rename-queue';
import { EMPTY_GAMES_HUB_NAMES, type GamesHubConfig, type GamesHubSettings, type HubActivity } from '../games-hub.types';
import type { GamesHubConfigService } from './games-hub-config.service';
import { hubChannelName } from './games-hub-channel-name';

export interface GamesHubChannelNameDeps {
  config: Pick<GamesHubConfigService, 'load' | 'guildsWithChannel' | 'saveNames'>;
  activity: () => Promise<HubActivity>;
  currentName: (channelId: string) => string | null;
  queue: Pick<ChannelRenameQueue, 'request' | 'retryFailed' | 'upcomingName'>;
  now?: () => Date;
}

export class GamesHubChannelNameService {
  private readonly lastKeys = new Map<string, string>();
  private running: Promise<void> | null = null;
  private rerun = false;

  constructor(private readonly deps: GamesHubChannelNameDeps) {}

  refresh(): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async settingsChanged(guildId: string, before: GamesHubSettings, after: GamesHubSettings): Promise<void> {
    const config = await this.deps.config.load(guildId);
    const leftChannel = before.channelId && (before.channelId !== after.channelId || !after.dynamicNameEnabled);
    if (leftChannel && before.dynamicNameEnabled) await this.restoreOriginalName(config, before.channelId!);
    if (after.channelId) {
      this.lastKeys.delete(after.channelId);
      this.deps.queue.retryFailed(after.channelId);
    }
    return this.refresh();
  }

  private async restoreOriginalName({ guildId, names }: GamesHubConfig, channelId: string): Promise<void> {
    this.lastKeys.delete(channelId);
    if (names.channelId !== channelId || !names.originalName) return;
    this.deps.queue.retryFailed(channelId);
    this.deps.queue.request(channelId, names.originalName, { urgent: true, current: this.deps.currentName(channelId) });
    await this.deps.config.saveNames(guildId, { ...EMPTY_GAMES_HUB_NAMES });
  }

  private async drain(): Promise<void> {
    do {
      this.rerun = false;
      await this.renameAll();
    } while (this.rerun);
  }

  private async originalNameOf({ guildId, names }: GamesHubConfig, channelId: string): Promise<string | null> {
    if (names.channelId === channelId && names.originalName) return names.originalName;
    const observed = this.deps.queue.upcomingName(channelId) ?? this.deps.currentName(channelId);
    if (!observed) return null;
    await this.deps.config.saveNames(guildId, { channelId, originalName: observed });
    return observed;
  }

  private async renameAll(): Promise<void> {
    const guildIds = await this.deps.config.guildsWithChannel();
    if (!guildIds.length) return;
    const activity = await this.deps.activity();
    const now = this.deps.now?.() ?? new Date();
    for (const guildId of guildIds) {
      const config = await this.deps.config.load(guildId);
      const { channelId, dynamicNameEnabled } = config.settings;
      if (!channelId || !dynamicNameEnabled) continue;
      const originalName = await this.originalNameOf(config, channelId);
      if (!originalName) continue;
      const { key, name } = hubChannelName(activity, config.settings, originalName, now);
      const urgent = this.lastKeys.get(channelId) !== key;
      this.lastKeys.set(channelId, key);
      this.deps.queue.request(channelId, name, { urgent, current: this.deps.currentName(channelId) });
    }
  }
}
