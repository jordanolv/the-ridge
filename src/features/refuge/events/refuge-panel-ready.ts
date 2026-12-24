import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { LogService } from '../../../shared/logs/logs.service';
import { DebouncedTask } from '../../../shared/utils/debounced-task';
import { RECORDS_REFRESH_DELAY_MS, retryingOnce, watchAscensionRecords } from '../services/refuge-records.watcher';
import { refugePanels } from '../services/refuge.runtime';

const warn = (message: string) => LogService.warning(message, { feature: 'refuge', title: 'Panneau du Refuge' });

async function syncPanels(client: Client): Promise<boolean> {
  try {
    const failures = await refugePanels(client).syncPublishedPanels();
    for (const { guildId, error } of failures) {
      await warn(`Panneau du Refuge non synchronisé sur le serveur ${guildId} : ${(error as Error).message}`);
    }
    return failures.length === 0;
  } catch (error) {
    await warn(`Panneaux du Refuge non synchronisés : ${(error as Error).message}`);
    return false;
  }
}

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    const refresh: DebouncedTask = new DebouncedTask(
      retryingOnce(() => syncPanels(client), () => void refresh.trigger()),
      RECORDS_REFRESH_DELAY_MS,
      error => console.error('[refuge] records refresh', error),
    );
    watchAscensionRecords(BotEventBus, refresh);
    await syncPanels(client);
  },
};
