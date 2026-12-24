import type { ButtonInteraction, Client } from 'discord.js';
import { discordPanelMessages, isMissingPermission, UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';
import { LogService } from '../../../shared/logs/logs.service';
import { ascensionRecordsSource } from '../../../shared/refuge/ascension-records.source';
import { refugeChannelFallbacks } from '../../../shared/refuge/refuge-channel-fallbacks';
import { RefugeConfigRepository } from '../repositories/refuge-config.repository';
import { RefugeActionRegistry, type RefugeActionRegistryDeps } from './refuge-action.registry';
import { RefugeConfigService } from './refuge-config.service';
import { RefugePanelNotConfiguredError, RefugePanelService } from './refuge-panel.service';
import { refugePanelRenderer } from './refuge-panel.render';

export const refugeConfig = new RefugeConfigService(RefugeConfigRepository, refugeChannelFallbacks);

export const refugeActions = new RefugeActionRegistry<ButtonInteraction>();

export const refugeActionDeps: RefugeActionRegistryDeps = {
  rule: async (guildId, key) => (await refugeConfig.load(guildId)).settings.actions[key],
  onError: (error, { key, userId }) =>
    LogService.error(`Action \`${key}\` du Refuge en échec pour <@${userId}> : ${(error as Error).message}`, { feature: 'refuge', title: 'Le Refuge' }),
};

const warnRecordsUnavailable = (error: unknown) =>
  void LogService.warning(`Records Ascension illisibles, panneau du Refuge rendu sans eux : ${(error as Error).message}`, { feature: 'refuge', title: 'Panneau du Refuge' });

let panels: RefugePanelService | null = null;

export function refugePanels(client: Client): RefugePanelService {
  panels ??= new RefugePanelService({ config: refugeConfig, messages: discordPanelMessages(client), render: refugePanelRenderer(ascensionRecordsSource, warnRecordsUnavailable) });
  return panels;
}

/** Erreur attendue côté admin (salon inutilisable, droits manquants) traduite en phrase ; les autres remontent telles quelles. */
export function describePanelError(error: unknown, channelId: string | null): string | null {
  const channel = channelId ? `<#${channelId}>` : 'ce salon';
  if (error instanceof RefugePanelNotConfiguredError) return error.message;
  if (error instanceof UnsupportedPanelChannelError) return `Je ne peux pas publier dans ${channel} : choisis un salon textuel ou un fil.`;
  if (isMissingPermission(error)) return `Il me manque les permissions *Voir le salon* et *Envoyer des messages* dans ${channel}.`;
  return null;
}
