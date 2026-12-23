import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import { LogService } from '../../../shared/logs/logs.service';
import { gamesHubChannelNames, LOG } from '../services/games-hub.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    const names = gamesHubChannelNames(client);
    const refresh = () =>
      names.refresh().catch(error => LogService.error(`Nom dynamique du salon des jeux : ${(error as Error).message}`, LOG).catch(() => {}));
    BotEventBus.on(HUB_ACTIVITY_CHANGED, refresh);
    await refresh();
  },
};
