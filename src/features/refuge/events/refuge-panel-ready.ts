import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { refugePanelRefresh, syncRefugePanels } from '../services/refuge-panel.refresh';
import { watchAscensionRecords } from '../services/refuge-records.watcher';
import { watchGamesProgram } from '../services/refuge-scene.watcher';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    const refresh = refugePanelRefresh(client);
    watchAscensionRecords(BotEventBus, refresh);
    watchGamesProgram(BotEventBus, refresh);
    await syncRefugePanels(client);
  },
};
