import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import { gamesHubPanelRefresh, syncGamesHubPanels } from '../services/games-hub-panel.refresh';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    const refresh = gamesHubPanelRefresh(client);
    BotEventBus.on(HUB_ACTIVITY_CHANGED, () => void refresh.trigger());
    await syncGamesHubPanels(client);
  },
};
