import { createHash } from 'node:crypto';
import type { ContainerBuilder } from 'discord.js';
import type { PanelMessages } from '../../../shared/discord/panel-messages';
import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import { EMPTY_CHRISTMAS_GIFT_MESSAGE, type ChristmasGiftMessageState } from '../christmas-gift.types';
import type { ChristmasGiftMessageData } from './christmas-gift.views';

export interface ChristmasGiftMessageStore {
  find(guildId: string): Promise<ChristmasGiftMessageState>;
  save(guildId: string, state: ChristmasGiftMessageState): Promise<void>;
  guildsWithMessage(): Promise<string[]>;
}

export interface ChristmasGiftMessageDeps {
  store: ChristmasGiftMessageStore;
  messages: PanelMessages;
  refugeChannelId: (guildId: string) => Promise<string | null>;
  data: (guildId: string) => Promise<ChristmasGiftMessageData>;
  render: (data: ChristmasGiftMessageData) => ContainerBuilder;
}

export type ChristmasGiftPublishOutcome = 'created' | 'updated' | 'moved';
export type ChristmasGiftRefreshOutcome = 'unchanged' | 'updated' | 'cleared';

export interface ChristmasGiftMessageStatus {
  refugeChannelId: string | null;
  published: boolean;
  channelId: string | null;
  messageId: string | null;
  upToDate: boolean;
}

export interface ChristmasGiftRefreshFailure {
  guildId: string;
  error: unknown;
}

export class ChristmasGiftRefugeMissingError extends Error {
  constructor() {
    super('Aucun salon n’est réglé pour Le Refuge : choisis-le dans la carte du panneau avant de publier le cadeau.');
  }
}

const signatureOf = (message: ContainerBuilder) => createHash('sha1').update(JSON.stringify(message.toJSON())).digest('hex');

/** Message distinct du panneau du Refuge : son id vit dans sa propre collection, la maintenance du panneau ne le voit pas. */
export class ChristmasGiftMessageService {
  private readonly queue = new KeyedQueue();

  constructor(private readonly deps: ChristmasGiftMessageDeps) {}

  publishOrUpdate(guildId: string): Promise<ChristmasGiftPublishOutcome> {
    return this.queue.run(guildId, async () => {
      const channelId = await this.deps.refugeChannelId(guildId);
      if (!channelId) throw new ChristmasGiftRefugeMissingError();
      const current = await this.deps.store.find(guildId);
      const message = this.deps.render(await this.deps.data(guildId));
      const signature = signatureOf(message);

      if (current.messageId && current.channelId === channelId && (await this.deps.messages.edit(channelId, current.messageId, message))) {
        await this.deps.store.save(guildId, { channelId, messageId: current.messageId, signature });
        return 'updated';
      }

      const messageId = await this.deps.messages.post(channelId, message);
      await this.deps.store.save(guildId, { channelId, messageId, signature });
      const moved = Boolean(current.messageId && current.channelId && current.channelId !== channelId);
      if (moved) await this.deps.messages.delete(current.channelId!, current.messageId!).catch(() => {});
      return moved ? 'moved' : 'created';
    });
  }

  remove(guildId: string): Promise<boolean> {
    return this.queue.run(guildId, async () => {
      const current = await this.deps.store.find(guildId);
      if (!current.messageId || !current.channelId) return false;
      await this.deps.messages.delete(current.channelId, current.messageId);
      await this.deps.store.save(guildId, { ...EMPTY_CHRISTMAS_GIFT_MESSAGE });
      return true;
    });
  }

  async status(guildId: string): Promise<ChristmasGiftMessageStatus> {
    const [current, refugeChannelId] = await Promise.all([this.deps.store.find(guildId), this.deps.refugeChannelId(guildId)]);
    const published = Boolean(current.messageId && current.channelId);
    const upToDate =
      published && current.channelId === refugeChannelId && current.signature === signatureOf(this.deps.render(await this.deps.data(guildId)));
    return { refugeChannelId, published, channelId: published ? current.channelId : null, messageId: published ? current.messageId : null, upToDate };
  }

  refresh(guildId: string): Promise<ChristmasGiftRefreshOutcome> {
    return this.queue.run(guildId, async () => {
      const current = await this.deps.store.find(guildId);
      if (!current.messageId || !current.channelId) return 'unchanged';
      const message = this.deps.render(await this.deps.data(guildId));
      const signature = signatureOf(message);
      if (current.signature === signature) return 'unchanged';
      if (await this.deps.messages.edit(current.channelId, current.messageId, message)) {
        await this.deps.store.save(guildId, { ...current, signature });
        return 'updated';
      }
      await this.deps.store.save(guildId, { ...EMPTY_CHRISTMAS_GIFT_MESSAGE });
      return 'cleared';
    });
  }

  async refreshAll(): Promise<ChristmasGiftRefreshFailure[]> {
    const failures: ChristmasGiftRefreshFailure[] = [];
    for (const guildId of await this.deps.store.guildsWithMessage()) {
      await this.refresh(guildId).catch(error => failures.push({ guildId, error }));
    }
    return failures;
  }
}
