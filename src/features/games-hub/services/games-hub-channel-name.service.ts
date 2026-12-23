import type { ChannelRenameQueue } from '../../../shared/discord/channel-rename-queue';
import type { GamesHubSettings, HubActivity } from '../games-hub.types';
import type { GamesHubConfigService } from './games-hub-config.service';
import { hubChannelName } from './games-hub-channel-name';
import { sanitizeChannelName } from './games-hub-channel-name.format';

export interface GamesHubChannelNameDeps {
  config: Pick<GamesHubConfigService, 'load' | 'guildsWithChannel'>;
  activity: () => Promise<HubActivity>;
  currentName: (channelId: string) => string | null;
  queue: Pick<ChannelRenameQueue, 'request'>;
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

  settingsChanged(before: GamesHubSettings, after: GamesHubSettings): Promise<void> {
    const leftChannel = before.channelId && (before.channelId !== after.channelId || !after.dynamicNameEnabled);
    if (leftChannel && before.dynamicNameEnabled) {
      this.restoreIdleName(before.channelId!, before.idleName);
    }
    if (after.channelId && (after.idleName !== before.idleName || after.nameTemplate !== before.nameTemplate)) {
      this.lastKeys.delete(after.channelId);
    }
    return this.refresh();
  }

  private restoreIdleName(channelId: string, idleName: string): void {
    this.lastKeys.delete(channelId);
    this.deps.queue.request(channelId, sanitizeChannelName(idleName), { urgent: true, current: this.deps.currentName(channelId) });
  }

  private async drain(): Promise<void> {
    do {
      this.rerun = false;
      await this.renameAll();
    } while (this.rerun);
  }

  private async renameAll(): Promise<void> {
    const guildIds = await this.deps.config.guildsWithChannel();
    if (!guildIds.length) return;
    const activity = await this.deps.activity();
    const now = this.deps.now?.() ?? new Date();
    for (const guildId of guildIds) {
      const { settings } = await this.deps.config.load(guildId);
      const channelId = settings.channelId;
      if (!channelId || !settings.dynamicNameEnabled) continue;
      const { key, name } = hubChannelName(activity, settings, now);
      const urgent = this.lastKeys.get(channelId) !== key;
      this.lastKeys.set(channelId, key);
      this.deps.queue.request(channelId, name, { urgent, current: this.deps.currentName(channelId) });
    }
  }
}
