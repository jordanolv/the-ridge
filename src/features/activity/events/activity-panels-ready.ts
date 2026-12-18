import { Events, type Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { activityPanels } from '../services/activity-panel.runtime';

const warn = (message: string) => LogService.warning(message, { feature: 'activity', title: 'Panneaux Activity' });

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    try {
      const failures = await activityPanels(client).refreshAll();
      for (const { channelId, error } of failures) {
        await warn(`Panneau du camp de base non mis à jour dans <#${channelId}> : ${(error as Error).message}`);
      }
    } catch (error) {
      await warn(`Panneaux du camp de base non mis à jour : ${(error as Error).message}`);
    }
  },
};
