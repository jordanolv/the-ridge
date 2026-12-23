import type { Client } from 'discord.js';
import { discordPanelMessages } from '../../../shared/discord/panel-messages';
import { activityViews } from '../activity-view-catalog';
import { ActivityPanelRepository } from '../repositories/activity-panel.repository';
import { ActivityPanelService } from './activity-panel.service';
import { activityPanel } from './activity-panel.view';

export { UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';

let service: ActivityPanelService | null = null;

export function activityPanels(client: Client): ActivityPanelService {
  service ??= new ActivityPanelService({
    store: ActivityPanelRepository,
    messages: discordPanelMessages(client),
    panel: () => activityPanel(activityViews()),
  });
  return service;
}
