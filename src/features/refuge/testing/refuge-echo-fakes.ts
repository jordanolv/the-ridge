import type { MessageCreateOptions } from 'discord.js';
import type { RefugeActionKey, RefugeConfig, RefugeSettings, RefugeTargetChannel } from '../refuge.types';
import { defaultRefugeSettings } from '../services/refuge-config.rules';
import type { ResolvedChannel } from '../services/refuge-config.service';
import { RefugeCooldowns } from '../services/refuge-cooldowns';
import { RefugeEchoService, type EchoComponents, type EchoDelivery, type EchoDestination, type RefugeEchoPublisher } from '../services/refuge-echo.service';

export const GUILD = '900000000000000001';
export const REFUGE_CHANNEL = '900000000000000010';
export const ACTIVITY_CHANNEL = '900000000000000020';
export const RL_CHANNEL = '900000000000000030';

export class FakeEchoPublisher implements RefugeEchoPublisher {
  readonly sent: { channelId: string; message: MessageCreateOptions }[] = [];
  readonly refusals = new Map<string, EchoDelivery>();
  readonly threads = new Set<string>();
  readonly noAttachFiles = new Set<string>();
  failWith: Error | null = null;

  async publish(channelId: string, build: (destination: EchoDestination) => MessageCreateOptions): Promise<EchoDelivery> {
    await new Promise(resolve => setImmediate(resolve));
    if (this.failWith) throw this.failWith;
    const refusal = this.refusals.get(channelId);
    if (refusal) return refusal;
    this.sent.push({ channelId, message: build({ inThread: this.threads.has(channelId), canAttachFiles: !this.noAttachFiles.has(channelId) }) });
    return { ok: true };
  }

  in(channelId: string) {
    return this.sent.filter(entry => entry.channelId === channelId);
  }
}

export function refugeConfigWith(patch: (settings: RefugeSettings) => void = () => {}): RefugeConfig {
  const settings = defaultRefugeSettings();
  settings.panelChannelId = REFUGE_CHANNEL;
  settings.activityChannelId = ACTIVITY_CHANNEL;
  patch(settings);
  return { guildId: GUILD, settings, panel: { channelId: REFUGE_CHANNEL, messageId: '900000000000000099', signature: 'sig' } };
}

export function setEcho(settings: RefugeSettings, key: RefugeActionKey, publicEcho: RefugeSettings['actions'][RefugeActionKey]['publicEcho'], cooldownSeconds = 300): void {
  settings.actions[key] = { ...settings.actions[key], publicEcho, cooldownSeconds };
}

export function enableAllActions(settings: RefugeSettings): void {
  for (const rule of Object.values(settings.actions)) rule.enabled = true;
}

export interface EchoHarness {
  echo: RefugeEchoService;
  publisher: FakeEchoPublisher;
  warnings: string[];
  clock: { now: number };
  fallbacks: Partial<Record<RefugeTargetChannel, string>>;
}

export function echoHarness(options: { components?: EchoComponents } = {}): EchoHarness {
  const publisher = new FakeEchoPublisher();
  const warnings: string[] = [];
  const clock = { now: Date.parse('2026-12-19T12:00:00Z') };
  const fallbacks: EchoHarness['fallbacks'] = { rocketLeagueChannelId: RL_CHANNEL };
  const channel = async (settings: RefugeSettings, target: RefugeTargetChannel): Promise<ResolvedChannel> => {
    if (settings[target]) return { channelId: settings[target], source: 'refuge' };
    const inherited = fallbacks[target];
    return inherited ? { channelId: inherited, source: 'fallback' } : { channelId: null, source: 'none' };
  };
  const echo = new RefugeEchoService({
    channel,
    publisher,
    cooldowns: new RefugeCooldowns(() => clock.now),
    warn: async message => {
      warnings.push(message);
    },
    components: options.components,
    now: () => clock.now,
  });
  return { echo, publisher, warnings, clock, fallbacks };
}
