import type { Client } from 'discord.js';
import { discordCanAttachFiles } from '../../../shared/discord/attach-files';
import { optionalBanner } from '../../../shared/discord/banners';
import { ChannelRenameQueue } from '../../../shared/discord/channel-rename-queue';
import { discordPanelMessages, isMissingPermission, UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';
import { withPersistentMessagesLock } from '../../../shared/discord/persistent-messages';
import { readHubActivity } from '../../../shared/games/games-hub-activity';
import { persistentMessageIds } from '../../../shared/games/games-hub-protected-messages';
import { gamesHubSources } from '../../../shared/games/games-hub-sources';
import { LogService } from '../../../shared/logs/logs.service';
import { GamesHubConfigRepository } from '../repositories/games-hub-config.repository';
import { discordHubMessages } from './games-hub-cleanup.discord';
import { GamesHubCleanupService, type CleanupReport } from './games-hub-cleanup.service';
import { GamesHubChannelNameService } from './games-hub-channel-name.service';
import { discordChannelRenamer } from './games-hub-channel-rename.discord';
import { GamesHubConfigService } from './games-hub-config.service';
import { GamesHubNotConfiguredError, GamesHubPanelService } from './games-hub-panel.service';

export const LOG = { feature: 'games-hub', title: '🕹️ Salon des jeux' };

export const gamesHubConfig = new GamesHubConfigService(GamesHubConfigRepository);

let panels: GamesHubPanelService | null = null;

const warnBannerUnavailable = (error: unknown) =>
  void LogService.warning(`Bannière du salon des jeux illisible, panneau publié sans : ${(error as Error).message}`, LOG).catch(() => {});

export function gamesHubPanels(client: Client): GamesHubPanelService {
  panels ??= new GamesHubPanelService({
    config: gamesHubConfig,
    messages: discordPanelMessages(client),
    cleanup: new GamesHubCleanupService(discordHubMessages(client), error =>
      void LogService.warning(`Suppression d’un message du salon des jeux en échec : ${(error as Error).message}`, LOG).catch(() => {}),
    ),
    persistentMessages: persistentMessageIds,
    exclusive: withPersistentMessagesLock,
    data: () => gamesHubSources(client).panelData(),
    banner: () => optionalBanner('jeux', warnBannerUnavailable),
    canAttachFiles: discordCanAttachFiles(client),
  });
  return panels;
}

let channelNames: GamesHubChannelNameService | null = null;

function warnRenameFailure(channelId: string, error: unknown): void {
  const reason = isMissingPermission(error) ? `il me manque *Gérer le salon* dans <#${channelId}>` : (error as Error).message;
  void LogService.warning(`Nom dynamique du salon des jeux non appliqué, nouvel essai dans 1 h : ${reason}`, LOG).catch(() => {});
}

export function gamesHubChannelNames(client: Client): GamesHubChannelNameService {
  if (channelNames) return channelNames;
  const service = new GamesHubChannelNameService({
    config: gamesHubConfig,
    activity: () => readHubActivity(),
    currentName: channelId => {
      const channel = client.channels.cache.get(channelId);
      return channel && 'name' in channel ? channel.name : null;
    },
    queue: new ChannelRenameQueue({ rename: discordChannelRenamer(client), onError: warnRenameFailure }),
  });
  gamesHubConfig.onSettingsChanged((guildId, before, after) => service.settingsChanged(guildId, before, after));
  channelNames = service;
  return service;
}

const STOP_REASONS: Record<NonNullable<CleanupReport['stoppedBy']>, string> = {
  'missing-permission': 'il me manque *Gérer les messages* et *Voir l’historique* dans le salon',
  'channel-unavailable': 'le salon est introuvable ou n’est pas un salon textuel',
  failed: 'erreur Discord inattendue',
};

export function describeCleanup(report: CleanupReport): string {
  const summary = `${report.deleted} message(s) supprimé(s), ${report.kept} conservé(s) (panneaux permanents, épinglés)${report.failed ? `, ${report.failed} en échec` : ''}`;
  return report.stoppedBy ? `${summary} — arrêté : ${STOP_REASONS[report.stoppedBy]}.` : `${summary}.`;
}

export function describeGamesHubError(error: unknown, channelId: string | null): string | null {
  const channel = channelId ? `<#${channelId}>` : 'ce salon';
  if (error instanceof GamesHubNotConfiguredError) return error.message;
  if (error instanceof UnsupportedPanelChannelError) return `Je ne peux pas publier dans ${channel} : choisis un salon textuel.`;
  if (isMissingPermission(error)) return `Il me manque les permissions *Voir le salon* et *Envoyer des messages* dans ${channel}.`;
  return null;
}

export async function runGamesHubMidnight(client: Client): Promise<void> {
  const service = gamesHubPanels(client);
  for (const guildId of await gamesHubConfig.guildsWithChannel()) {
    try {
      const result = await service.runMidnight(guildId);
      if (result.outcome === 'cleanup-skipped') {
        await LogService.error(`Nettoyage de minuit annulé, messages permanents illisibles (${guildId}) : ${(result.error as Error).message}`, LOG);
        continue;
      }
      if (result.outcome !== 'cleaned') continue;
      const message = `Nettoyage de minuit : ${describeCleanup(result.cleanup)}`;
      await (result.cleanup.stoppedBy ? LogService.warning(message, LOG) : LogService.info(message, LOG));
    } catch (error) {
      await LogService.error(`Nettoyage de minuit du salon des jeux en échec (${guildId}) : ${(error as Error).message}`, LOG).catch(() => {});
    }
  }
}
