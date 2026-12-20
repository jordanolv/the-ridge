import { Events, type Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { gamesHubPanels, LOG } from '../services/games-hub.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    try {
      for (const { guildId, error } of await gamesHubPanels(client).syncPublishedPanels()) {
        await LogService.warning(`Panneau des jeux non synchronisé sur le serveur ${guildId} : ${(error as Error).message}`, LOG);
      }
    } catch (error) {
      await LogService.warning(`Panneaux des jeux non synchronisés : ${(error as Error).message}`, LOG).catch(() => {});
    }
  },
};
