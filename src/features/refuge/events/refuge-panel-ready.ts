import { Events, type Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { refugePanels } from '../services/refuge.runtime';

const warn = (message: string) => LogService.warning(message, { feature: 'refuge', title: 'Panneau du Refuge' });

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    try {
      for (const { guildId, error } of await refugePanels(client).syncPublishedPanels()) {
        await warn(`Panneau du Refuge non synchronisé sur le serveur ${guildId} : ${(error as Error).message}`);
      }
    } catch (error) {
      await warn(`Panneaux du Refuge non synchronisés : ${(error as Error).message}`);
    }
  },
};
