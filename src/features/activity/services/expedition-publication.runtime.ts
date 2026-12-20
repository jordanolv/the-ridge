import { MessageFlags, type Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersPublicationTarget } from '../../../shared/refuge/peak-hunters-channel';
import { ExpeditionPublicationService } from './expedition-publication.service';
import { expeditionPublication } from './expedition-publication.view';

const LOG_OPTIONS = { feature: 'activity', title: '🧭 Publication des expéditions' };

let service: ExpeditionPublicationService | null = null;

export function expeditionPublications(client: Client): ExpeditionPublicationService {
  service ??= new ExpeditionPublicationService({
    target: () => peakHuntersPublicationTarget(getGuildId()),
    send: async (channelId, expedition, { contextualButtonsEnabled }) => {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isSendable() || channel.isDMBased()) throw new Error(`Le salon <#${channelId}> n'accepte pas les publications`);
      const message = await channel.send({
        components: [expeditionPublication(expedition, { buttons: contextualButtonsEnabled && !channel.isThread() })],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
      return message.id;
    },
    report: (expedition, outcome) =>
      LogService.record({
        ...LOG_OPTIONS,
        level: outcome.status === 'failed' ? 'warning' : 'info',
        kind: 'app',
        userId: expedition.userId,
        channelId: outcome.status === 'failed' ? (outcome.channelId ?? undefined) : undefined,
        message:
          outcome.status === 'failed'
            ? `Expédition de <@${expedition.userId}> non publiée : ${outcome.error}`
            : `Expédition de <@${expedition.userId}> non publiée : aucun salon Peak Hunters hors panneau du Refuge`,
      }),
  });
  return service;
}
