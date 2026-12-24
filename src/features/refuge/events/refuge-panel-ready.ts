import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { LogService } from '../../../shared/logs/logs.service';
import { DebouncedTask } from '../../../shared/utils/debounced-task';
import { RECORDS_REFRESH_DELAY_MS, watchAscensionRecords } from '../services/refuge-records.watcher';
import { refugePanels } from '../services/refuge.runtime';

const warn = (message: string) => LogService.warning(message, { feature: 'refuge', title: 'Panneau du Refuge' });

async function syncPanels(client: Client): Promise<void> {
  try {
    for (const { guildId, error } of await refugePanels(client).syncPublishedPanels()) {
      await warn(`Panneau du Refuge non synchronisé sur le serveur ${guildId} : ${(error as Error).message}`);
    }
  } catch (error) {
    await warn(`Panneaux du Refuge non synchronisés : ${(error as Error).message}`);
  }
}

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    await syncPanels(client);
    watchAscensionRecords(BotEventBus, new DebouncedTask(() => syncPanels(client), RECORDS_REFRESH_DELAY_MS, error => console.error('[refuge] records refresh', error)));
  },
};
