import type { Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { DebouncedTask } from '../../../shared/utils/debounced-task';
import { gamesHubPanels, LOG } from './games-hub.runtime';

export const GAMES_HUB_PANEL_REFRESH_DELAY_MS = 5_000;

export async function syncGamesHubPanels(client: Client): Promise<void> {
  try {
    for (const { guildId, error } of await gamesHubPanels(client).syncPublishedPanels()) {
      await LogService.warning(`Panneau des jeux non synchronisé sur le serveur ${guildId} : ${(error as Error).message}`, LOG);
    }
  } catch (error) {
    await LogService.warning(`Panneaux des jeux non synchronisés : ${(error as Error).message}`, LOG).catch(() => {});
  }
}

let refresh: DebouncedTask | null = null;

export function gamesHubPanelRefresh(client: Client): DebouncedTask {
  refresh ??= new DebouncedTask(() => syncGamesHubPanels(client), GAMES_HUB_PANEL_REFRESH_DELAY_MS, error =>
    console.error('[games-hub] panel refresh', error),
  );
  return refresh;
}
