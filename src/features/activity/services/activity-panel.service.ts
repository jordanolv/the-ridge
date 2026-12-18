import { createHash } from 'node:crypto';
import type { ContainerBuilder } from 'discord.js';

export interface ActivityPanelRecord {
  guildId: string;
  channelId: string;
  messageId: string;
  signature: string;
}

export interface ActivityPanelStore {
  find(channelId: string): Promise<ActivityPanelRecord | null>;
  all(): Promise<ActivityPanelRecord[]>;
  save(record: ActivityPanelRecord): Promise<void>;
  remove(channelId: string): Promise<void>;
}

export interface ActivityPanelMessages {
  post(channelId: string, panel: ContainerBuilder): Promise<string>;
  /** Faux si le message n'existe plus. */
  edit(channelId: string, messageId: string, panel: ContainerBuilder): Promise<boolean>;
  delete(channelId: string, messageId: string): Promise<void>;
}

export interface ActivityPanelDeps {
  store: ActivityPanelStore;
  messages: ActivityPanelMessages;
  panel: () => ContainerBuilder;
}

export type PublishOutcome = 'created' | 'updated';

export interface PanelRefreshFailure {
  channelId: string;
  error: unknown;
}

const signatureOf = (panel: ContainerBuilder) => createHash('sha1').update(JSON.stringify(panel.toJSON())).digest('hex');

export class ActivityPanelService {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: ActivityPanelDeps) {}

  publish(guildId: string, channelId: string): Promise<PublishOutcome> {
    return this.oneAtATime(channelId, async () => {
      const panel = this.deps.panel();
      const signature = signatureOf(panel);
      const existing = await this.deps.store.find(channelId);
      if (existing && (await this.deps.messages.edit(channelId, existing.messageId, panel))) {
        await this.deps.store.save({ ...existing, signature });
        return 'updated';
      }
      const messageId = await this.deps.messages.post(channelId, panel);
      await this.deps.store.save({ guildId, channelId, messageId, signature });
      return 'created';
    });
  }

  remove(channelId: string): Promise<boolean> {
    return this.oneAtATime(channelId, async () => {
      const existing = await this.deps.store.find(channelId);
      if (!existing) return false;
      await this.deps.messages.delete(channelId, existing.messageId);
      await this.deps.store.remove(channelId);
      return true;
    });
  }

  /** Un salon devenu inaccessible garde son panneau en base et n'empêche pas de mettre à jour les suivants. */
  async refreshAll(): Promise<PanelRefreshFailure[]> {
    const panel = this.deps.panel();
    const signature = signatureOf(panel);
    const failures: PanelRefreshFailure[] = [];
    for (const { channelId, signature: previous } of await this.deps.store.all()) {
      if (previous === signature) continue;
      await this.oneAtATime(channelId, async () => {
        const record = await this.deps.store.find(channelId);
        if (!record || record.signature === signature) return;
        if (await this.deps.messages.edit(channelId, record.messageId, panel)) await this.deps.store.save({ ...record, signature });
        else await this.deps.store.remove(channelId);
      }).catch(error => failures.push({ channelId, error }));
    }
    return failures;
  }

  private oneAtATime<T>(channelId: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(channelId) ?? Promise.resolve()).catch(() => undefined).then(task);
    this.queues.set(channelId, next);
    return next;
  }
}
