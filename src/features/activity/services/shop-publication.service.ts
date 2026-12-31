import {
  DEFAULT_ACTIVITY_ECHO_COOLDOWN_MS,
  RefugeCooldowns,
  createRateLimitedWarner,
  describeEchoRefusal,
  type ActivityEchoTarget,
  type RefugeEchoPublisher,
} from '../../../shared/refuge/activity-echo';
import { shopPurchasePayload, type PublishedShopPurchase } from './shop-publication.view';

const MAX_REMEMBERED_REQUESTS = 500;

export type ShopPublicationSkipReason = 'duplicate' | 'no-channel' | 'cooldown' | 'channel-unavailable' | 'failed';

export type ShopPublicationOutcome =
  | { status: 'published'; channelId: string }
  | { status: 'skipped'; reason: ShopPublicationSkipReason };

export interface ShopPublicationDeps {
  target(): Promise<ActivityEchoTarget>;
  publisher: RefugeEchoPublisher;
  warn(message: string): Promise<void>;
  cooldownMs?: number;
  now?: () => number;
}

const skipped = (reason: ShopPublicationSkipReason): ShopPublicationOutcome => ({ status: 'skipped', reason });
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

export class ShopPublicationService {
  private readonly cooldowns: RefugeCooldowns;
  private readonly publishedRequests = new Set<string>();
  private readonly warnOnce: (key: string, message: string) => Promise<void>;
  private readonly cooldownMs: number;

  constructor(private readonly deps: ShopPublicationDeps) {
    const now = deps.now ?? Date.now;
    this.cooldowns = new RefugeCooldowns(now);
    this.warnOnce = createRateLimitedWarner(deps.warn, now);
    this.cooldownMs = deps.cooldownMs ?? DEFAULT_ACTIVITY_ECHO_COOLDOWN_MS;
  }

  async publish(purchase: PublishedShopPurchase): Promise<ShopPublicationOutcome> {
    try {
      return await this.tryPublish(purchase);
    } catch (error) {
      await this.warnOnce(
        `shop:${purchase.item.id}:error`,
        `Écho boutique de <@${purchase.userId}> en échec : ${errorText(error)}`,
      );
      return skipped('failed');
    }
  }

  private async tryPublish(purchase: PublishedShopPurchase): Promise<ShopPublicationOutcome> {
    const requestKey = `${purchase.userId}:${purchase.requestId}`;
    if (this.publishedRequests.has(requestKey)) return skipped('duplicate');

    const target = await this.deps.target();
    if (!target.channelId) return skipped('no-channel');

    const lease = this.cooldowns.acquire(`${target.guildId}:${purchase.userId}:${purchase.item.id}`, this.cooldownMs);
    if (!lease) return skipped('cooldown');

    try {
      const delivery = await this.deps.publisher.publish(target.channelId, ({ inThread }) =>
        shopPurchasePayload(purchase, {
          showButtons: target.contextualButtonsEnabled && !inThread,
          showShopButton: target.activityButtons.shop,
        }),
      );
      if (delivery.ok === false) {
        lease.release();
        await this.warnOnce(
          `${target.guildId}:${target.channelId}:${delivery.reason}`,
          `Écho boutique non envoyé : ${describeEchoRefusal(target.channelId, delivery.reason, delivery.detail)}.`,
        );
        return skipped('channel-unavailable');
      }
      lease.confirm();
      this.remember(requestKey);
      return { status: 'published', channelId: target.channelId };
    } catch (error) {
      lease.release();
      throw error;
    }
  }

  private remember(key: string): void {
    this.publishedRequests.add(key);
    if (this.publishedRequests.size > MAX_REMEMBERED_REQUESTS) {
      const oldest = this.publishedRequests.values().next().value;
      if (oldest !== undefined) this.publishedRequests.delete(oldest);
    }
  }
}
