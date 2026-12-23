import { refugeConfig } from '../../features/refuge/services/refuge.runtime';

export interface RefugeGiftChannels {
  refugeChannelId: string | null;
  /** Salon d'activité du Refuge (ou son repli), jamais le salon du panneau. */
  activityChannelId: string | null;
}

export async function loadRefugeGiftChannels(guildId: string): Promise<RefugeGiftChannels> {
  const { settings, panel } = await refugeConfig.load(guildId);
  const refugeChannelId = settings.panelChannelId ?? panel.channelId;
  const activity = (await refugeConfig.targetChannel(settings, 'activityChannelId')).channelId;
  return { refugeChannelId, activityChannelId: activity && activity !== refugeChannelId && activity !== panel.channelId ? activity : null };
}
