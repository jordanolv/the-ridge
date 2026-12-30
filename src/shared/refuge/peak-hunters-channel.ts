import type { RefugeSettings } from '../../features/refuge/refuge.types';
import type { RefugeChannelFallbacks } from '../../features/refuge/services/refuge-config.service';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';
import { refugeChannelFallbacks } from './refuge-channel-fallbacks';

type ChannelLookup = () => Promise<string | null>;

export interface PeakHuntersPublicationTarget {
  channelId: string | null;
  contextualButtonsEnabled: boolean;
}

export interface PeakHuntersChannelDeps {
  load(guildId: string): Promise<{
    settings: Pick<RefugeSettings, 'panelChannelId' | 'collectionChannelId' | 'activityChannelId' | 'contextualButtonsEnabled'>;
    panel: { channelId: string | null };
  }>;
  fallbacks: Pick<RefugeChannelFallbacks, 'collectionChannelId' | 'activityChannelId'>;
}

export async function firstAllowedChannel(lookups: readonly ChannelLookup[], forbidden: ReadonlySet<string>): Promise<string | null> {
  for (const lookup of lookups) {
    const channelId = await lookup();
    if (channelId && !forbidden.has(channelId)) return channelId;
  }
  return null;
}

/** Le salon du panneau du Refuge n'accueille que le panneau : une publication Peak Hunters passe au salon suivant. */
export function peakHuntersTargetResolver({ load, fallbacks }: PeakHuntersChannelDeps) {
  return async (guildId: string): Promise<PeakHuntersPublicationTarget> => {
    const { settings, panel } = await load(guildId);
    const forbidden = new Set([settings.panelChannelId, panel.channelId].filter((id): id is string => Boolean(id)));
    const channelId = await firstAllowedChannel(
      [
        async () => settings.collectionChannelId,
        fallbacks.collectionChannelId,
        async () => settings.activityChannelId,
        fallbacks.activityChannelId,
      ],
      forbidden,
    );
    return { channelId, contextualButtonsEnabled: settings.contextualButtonsEnabled };
  };
}

export const peakHuntersPublicationTarget = peakHuntersTargetResolver({
  load: guildId => refugeConfig.load(guildId),
  fallbacks: refugeChannelFallbacks,
});

/** Salon d'activité du Refuge (`#📡・activité`), puis son repli ; jamais le salon du panneau. */
export function activityTargetResolver({ load, fallbacks }: PeakHuntersChannelDeps) {
  return async (guildId: string): Promise<string | null> => {
    const { settings, panel } = await load(guildId);
    const forbidden = new Set([settings.panelChannelId, panel.channelId].filter((id): id is string => Boolean(id)));
    return firstAllowedChannel([async () => settings.activityChannelId, fallbacks.activityChannelId], forbidden);
  };
}

export const activityPublicationChannel = activityTargetResolver({
  load: guildId => refugeConfig.load(guildId),
  fallbacks: refugeChannelFallbacks,
});
