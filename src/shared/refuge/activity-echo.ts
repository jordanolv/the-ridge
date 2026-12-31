import { RefugeCooldowns } from '../../features/refuge/services/refuge-cooldowns';
import { discordEchoPublisher } from '../../features/refuge/services/refuge-echo.discord';
import type { EchoDelivery, EchoDestination, EchoRefusal, RefugeEchoPublisher } from '../../features/refuge/services/refuge-echo.service';
import type { RefugeActivityButtonKey } from '../../features/refuge/refuge.types';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';
import { firstAllowedChannel } from './peak-hunters-channel';
import { refugeChannelFallbacks } from './refuge-channel-fallbacks';

export { RefugeCooldowns, discordEchoPublisher };
export type { EchoDelivery, EchoDestination, EchoRefusal, RefugeEchoPublisher };

export const DEFAULT_ACTIVITY_ECHO_COOLDOWN_MS = 300_000;
export const ECHO_WARNING_INTERVAL_MS = 3_600_000;

const REFUSAL_LABELS: Record<EchoRefusal, string> = {
  missing: 'introuvable',
  unsupported: 'n’accepte pas de messages',
  forbidden: 'inaccessible',
};

export function describeEchoRefusal(channelId: string, reason: EchoRefusal, detail?: string): string {
  const suffix = detail ? ` (${detail})` : '';
  return `<#${channelId}> ${REFUSAL_LABELS[reason]}${suffix}`;
}

export function createRateLimitedWarner(
  warn: (message: string) => Promise<void>,
  now: () => number = Date.now,
  intervalMs = ECHO_WARNING_INTERVAL_MS,
): (key: string, message: string) => Promise<void> {
  const lastWarnings = new Map<string, number>();
  return async (key, message) => {
    const current = now();
    const last = lastWarnings.get(key);
    if (last !== undefined && current - last < intervalMs) return;
    lastWarnings.set(key, current);
    await warn(message).catch(() => undefined);
  };
}

export interface ActivityEchoTarget {
  guildId: string;
  channelId: string | null;
  contextualButtonsEnabled: boolean;
  activityButtons: Readonly<Record<RefugeActivityButtonKey, boolean>>;
}

export async function loadActivityEchoTarget(guildId: string): Promise<ActivityEchoTarget> {
  const { settings, panel } = await refugeConfig.load(guildId);
  const forbidden = new Set([settings.panelChannelId, panel.channelId].filter((id): id is string => Boolean(id)));
  const channelId = await firstAllowedChannel(
    [async () => settings.activityChannelId, refugeChannelFallbacks.activityChannelId],
    forbidden,
  );
  return {
    guildId,
    channelId,
    contextualButtonsEnabled: settings.contextualButtonsEnabled,
    activityButtons: settings.activityButtons,
  };
}
