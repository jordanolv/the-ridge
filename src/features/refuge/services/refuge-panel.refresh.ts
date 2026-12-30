import type { Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { DebouncedTask } from '../../../shared/utils/debounced-task';
import { retryingOnce } from './refuge-records.watcher';
import { PANEL_REFRESH_DELAY_MS } from './refuge-scene.watcher';
import { refugePanels } from './refuge.runtime';

const warn = (message: string) => LogService.warning(message, { feature: 'refuge', title: 'Panneau du Refuge' });

export async function syncRefugePanels(client: Client): Promise<boolean> {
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

let refresh: DebouncedTask | null = null;

export function refugePanelRefresh(client: Client): DebouncedTask {
  if (refresh) return refresh;
  const task: DebouncedTask = new DebouncedTask(
    retryingOnce(() => syncRefugePanels(client), () => void task.trigger()),
    PANEL_REFRESH_DELAY_MS,
    error => console.error('[refuge] panel refresh', error),
  );
  refresh = task;
  return task;
}
