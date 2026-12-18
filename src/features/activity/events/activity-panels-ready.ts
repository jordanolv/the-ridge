import { Events, type Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { activityPanels } from '../services/activity-panel.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    await activityPanels(client)
      .refreshAll()
      .catch(error =>
        LogService.warning(`Panneaux du camp de base non mis à jour : ${(error as Error).message}`, {
          feature: 'activity',
          title: 'Panneaux Activity',
        }),
      );
  },
};
