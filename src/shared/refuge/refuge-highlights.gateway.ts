import { refugeConfig } from '../../features/refuge/services/refuge.runtime';
import { REFUGE_ACTION_KEYS, type RefugeActionKey, type RefugeHighlights } from '../../features/refuge/refuge.types';

export type { RefugeActionKey, RefugeHighlights };

export interface RefugeHighlightSettings {
  highlights: RefugeHighlights;
  contextualButtonsEnabled: boolean;
  enabledActions: ReadonlySet<RefugeActionKey>;
  panelChannelId: string | null;
  activityChannelId: string | null;
  rocketLeagueChannelId: string | null;
}

export async function loadRefugeHighlightSettings(guildId: string): Promise<RefugeHighlightSettings> {
  const { settings } = await refugeConfig.load(guildId);
  const channels = await refugeConfig.targetChannels(settings);
  return {
    highlights: settings.highlights,
    contextualButtonsEnabled: settings.contextualButtonsEnabled,
    enabledActions: new Set(REFUGE_ACTION_KEYS.filter(key => settings.actions[key].enabled)),
    panelChannelId: settings.panelChannelId,
    activityChannelId: channels.activityChannelId.channelId,
    rocketLeagueChannelId: channels.rocketLeagueChannelId.channelId,
  };
}

/** Paliers que la Vie du serveur annoncera ; aucun quand les annonces de série sont coupées ou la config illisible. */
export async function announcedDailyStreakMilestones(guildId: string | null): Promise<number[]> {
  if (!guildId) return [];
  const settings = await refugeConfig.load(guildId).then(config => config.settings, () => null);
  const highlights = settings?.highlights;
  return highlights?.enabled && highlights.dailyStreakEnabled ? highlights.dailyStreakMilestones : [];
}
