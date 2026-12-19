import type { MessageCreateOptions } from 'discord.js';
import type { RefugeActionKey, RefugeConfig, RefugeSettings, RefugeTargetChannel } from '../refuge.types';
import { publicMessage, type RefugeCard, type RefugeTopLevelComponent } from './refuge-card';
import type { ResolvedChannel } from './refuge-config.service';
import { cooldownKey, type RefugeCooldowns } from './refuge-cooldowns';

export type EchoRefusal = 'missing' | 'unsupported' | 'forbidden';
export type EchoDelivery = { ok: true } | { ok: false; reason: EchoRefusal; detail?: string };

export interface RefugeEchoPublisher {
  publish(channelId: string, message: MessageCreateOptions): Promise<EchoDelivery>;
}

export interface RefugeEchoRequest {
  config: RefugeConfig;
  key: RefugeActionKey;
  userId: string;
  target: RefugeTargetChannel;
  headline: string;
  card: RefugeCard;
  milestone?: boolean;
}

export type EchoSkipReason = 'off' | 'no-milestone' | 'no-channel' | 'refuge-channel' | 'cooldown' | 'channel-unavailable' | 'failed';
export type EchoOutcome = { status: 'posted'; channelId: string } | { status: 'skipped'; reason: EchoSkipReason };

/** Boutons posés sous chaque écho public : le point d'entrée des boutons contextualisés. */
export type EchoComponents = (input: { key: RefugeActionKey; settings: RefugeSettings }) => RefugeTopLevelComponent[];

export interface RefugeEchoDeps {
  channel: (settings: RefugeSettings, target: RefugeTargetChannel) => Promise<ResolvedChannel>;
  publisher: RefugeEchoPublisher;
  cooldowns: RefugeCooldowns;
  warn: (message: string) => Promise<void>;
  components?: EchoComponents;
  now?: () => number;
}

const WARNING_INTERVAL_MS = 3600_000;

const REFUSALS: Record<EchoRefusal, string> = {
  missing: 'introuvable',
  unsupported: 'n’accepte pas de messages',
  forbidden: 'inaccessible',
};

const skipped = (reason: EchoSkipReason): EchoOutcome => ({ status: 'skipped', reason });

export class RefugeEchoService {
  private readonly lastWarnings = new Map<string, number>();

  constructor(private readonly deps: RefugeEchoDeps) {}

  /** Ne lève jamais : l'écho est un bonus, la réponse éphémère ne doit pas en dépendre. */
  async publish(request: RefugeEchoRequest): Promise<EchoOutcome> {
    try {
      return await this.tryPublish(request);
    } catch (error) {
      await this.warnOnce(`${request.config.guildId}:${request.key}:error`, `Écho public de \`${request.key}\` en échec : ${(error as Error).message}`);
      return skipped('failed');
    }
  }

  private async tryPublish({ config, key, userId, target, headline, card, milestone }: RefugeEchoRequest): Promise<EchoOutcome> {
    const { settings, guildId } = config;
    const rule = settings.actions[key];
    if (rule.publicEcho === 'off') return skipped('off');
    if (rule.publicEcho === 'milestone_only' && !milestone) return skipped('no-milestone');

    const { channelId } = await this.deps.channel(settings, target);
    if (!channelId) return skipped('no-channel');
    if (channelId === settings.panelChannelId || channelId === config.panel.channelId) {
      await this.warnOnce(`${guildId}:${channelId}:refuge`, `Écho public de \`${key}\` ignoré : <#${channelId}> est le salon du Refuge.`);
      return skipped('refuge-channel');
    }

    const lease = this.deps.cooldowns.acquire(cooldownKey(guildId, userId, key), rule.cooldownSeconds * 1000);
    if (!lease) return skipped('cooldown');

    try {
      const extraRows = this.deps.components?.({ key, settings }) ?? [];
      const delivery = await this.deps.publisher.publish(channelId, publicMessage(card, headline, extraRows));
      if (delivery.ok === false) {
        lease.release();
        const detail = delivery.detail ? ` (${delivery.detail})` : '';
        await this.warnOnce(`${guildId}:${channelId}:${delivery.reason}`, `Écho public de \`${key}\` non envoyé : <#${channelId}> ${REFUSALS[delivery.reason]}${detail}.`);
        return skipped('channel-unavailable');
      }
      lease.confirm();
      return { status: 'posted', channelId };
    } catch (error) {
      lease.release();
      throw error;
    }
  }

  private async warnOnce(key: string, message: string): Promise<void> {
    const now = (this.deps.now ?? Date.now)();
    const last = this.lastWarnings.get(key);
    if (last !== undefined && now - last < WARNING_INTERVAL_MS) return;
    this.lastWarnings.set(key, now);
    await this.deps.warn(message).catch(() => undefined);
  }
}
