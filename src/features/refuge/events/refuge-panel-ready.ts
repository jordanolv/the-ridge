import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { LogService } from '../../../shared/logs/logs.service';
import { warmUpBalanceBanner } from '../services/balance-banner.renderer';
import { refugePanelRefresh, syncRefugePanels } from '../services/refuge-panel.refresh';
import { watchAscensionRecords } from '../services/refuge-records.watcher';
import { watchGamesProgram } from '../services/refuge-scene.watcher';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    warmUpBalanceBanner().catch(error =>
      LogService.warning(`Préparation de la bannière du solde échouée : ${(error as Error).message}`, { feature: 'refuge', title: 'Solde' }).catch(() => undefined),
    );
    const refresh = refugePanelRefresh(client);
    watchAscensionRecords(BotEventBus, refresh);
    watchGamesProgram(BotEventBus, refresh);
    await syncRefugePanels(client);
  },
};
