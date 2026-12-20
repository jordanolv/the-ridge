import type { Client } from 'discord.js';
import { discordPanelMessages, isMissingPermission, UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';
import { gamesHubSources } from '../../../shared/games/games-hub-sources';
import { LogService } from '../../../shared/logs/logs.service';
import { GamesHubConfigRepository } from '../repositories/games-hub-config.repository';
import { discordHubMessages } from './games-hub-cleanup.discord';
import { GamesHubCleanupService, type CleanupReport } from './games-hub-cleanup.service';
import { GamesHubConfigService } from './games-hub-config.service';
import { GamesHubNotConfiguredError, GamesHubPanelService } from './games-hub-panel.service';

export const LOG = { feature: 'games-hub', title: '🕹️ Salon des jeux' };

export const gamesHubConfig = new GamesHubConfigService(GamesHubConfigRepository);

let panels: GamesHubPanelService | null = null;

export function gamesHubPanels(client: Client): GamesHubPanelService {
  panels ??= new GamesHubPanelService({
    config: gamesHubConfig,
    messages: discordPanelMessages(client),
    cleanup: new GamesHubCleanupService(discordHubMessages(client), error =>
      void LogService.warning(`Suppression d’un message du salon des jeux en échec : ${(error as Error).message}`, LOG).catch(() => {}),
    ),
    data: () => gamesHubSources(client).panelData(),
  });
  return panels;
}

const STOP_REASONS: Record<NonNullable<CleanupReport['stoppedBy']>, string> = {
  'missing-permission': 'il me manque *Gérer les messages* et *Voir l’historique* dans le salon',
  'channel-unavailable': 'le salon est introuvable ou n’est pas un salon textuel',
  failed: 'erreur Discord inattendue',
};

export function describeCleanup(report: CleanupReport): string {
  const summary = `${report.deleted} message(s) supprimé(s), ${report.kept} conservé(s) (panneau, épinglés)${report.failed ? `, ${report.failed} en échec` : ''}`;
  return report.stoppedBy ? `${summary} — arrêté : ${STOP_REASONS[report.stoppedBy]}.` : `${summary}.`;
}

/** Erreur attendue côté admin traduite en phrase ; les autres remontent telles quelles. */
export function describeGamesHubError(error: unknown, channelId: string | null): string | null {
  const channel = channelId ? `<#${channelId}>` : 'ce salon';
  if (error instanceof GamesHubNotConfiguredError) return error.message;
  if (error instanceof UnsupportedPanelChannelError) return `Je ne peux pas publier dans ${channel} : choisis un salon textuel.`;
  if (isMissingPermission(error)) return `Il me manque les permissions *Voir le salon* et *Envoyer des messages* dans ${channel}.`;
  return null;
}

/** Minuit : nettoie chaque salon des jeux configuré puis rafraîchit son panneau. Ne lève jamais. */
export async function runGamesHubMidnight(client: Client): Promise<void> {
  const service = gamesHubPanels(client);
  for (const guildId of await gamesHubConfig.guildsWithChannel()) {
    try {
      const result = await service.runMidnight(guildId);
      if (result.outcome !== 'cleaned') continue;
      const message = `Nettoyage de minuit : ${describeCleanup(result.cleanup)}`;
      await (result.cleanup.stoppedBy ? LogService.warning(message, LOG) : LogService.info(message, LOG));
    } catch (error) {
      await LogService.error(`Nettoyage de minuit du salon des jeux en échec (${guildId}) : ${(error as Error).message}`, LOG).catch(() => {});
    }
  }
}
