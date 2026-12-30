import { refugeConfig } from '../../features/refuge/services/refuge.runtime';

export async function refugePanelChannelId(guildId: string | null): Promise<string | null> {
  if (!guildId) return null;
  return refugeConfig.load(guildId).then(config => config.settings.panelChannelId, () => null);
}
