import { AttachmentBuilder, DiscordAPIError, MessageFlags, PermissionFlagsBits, type Client, type Message, type SendableChannels } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { PeakHuntersConfigRepository } from '../../peak-hunters/repositories/peak-hunters-config.repository';
import { renderPackStrip } from '../../peak-hunters/services/pack-strip.service';
import { ActivityPackOpeningRepository } from '../repositories/activity-pack-opening.repository';
import { ActivityLiveService } from './activity-live.service';
import { PackPublicationService, PublicationRefusedError, type PackPublicationGateway } from './pack-publication.service';
import { openedCards } from './opening-cards';
import { isPublicationOf, packPublication, publicationFileName } from './pack-publication.view';

const RECENT_MESSAGES = 50;
const LOG_OPTIONS = { feature: 'activity', title: '📦 Publication des packs' };

/** Une requête refusée (4xx hors limite de débit) le sera encore : inutile de réessayer. */
const isDefinitive = (error: unknown) => error instanceof DiscordAPIError && error.status >= 400 && error.status < 500 && error.status !== 429;

async function publicationChannel(client: Client, channelId: string): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId).catch(error => {
    throw isDefinitive(error) ? new PublicationRefusedError(`Salon <#${channelId}> introuvable`) : error;
  });
  if (!channel?.isSendable() || channel.isDMBased() || !client.user) {
    throw new PublicationRefusedError(`Le salon <#${channelId}> n'accepte pas les publications`);
  }

  const send = channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
  const missing = channel.permissionsFor(client.user)?.missing([PermissionFlagsBits.ViewChannel, send, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory]);
  if (!missing || missing.length > 0) {
    throw new PublicationRefusedError(`Permissions manquantes dans <#${channelId}> : ${missing?.join(', ') ?? 'inconnues'}`);
  }
  return channel;
}

function textContents(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(textContents);
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) => (key === 'content' && typeof value === 'string' ? [value] : textContents(value)));
}

const asPosted = (message: Message) => ({
  authorId: message.author.id,
  createdAt: message.createdTimestamp,
  attachmentNames: message.attachments.map(attachment => attachment.name),
  text: textContents(message.components.map(component => component.toJSON())).join('\n'),
});

function discordGateway(client: Client): PackPublicationGateway {
  const guard = <T>(work: () => Promise<T>) =>
    work().catch(error => {
      throw isDefinitive(error) ? new PublicationRefusedError((error as Error).message) : error;
    });

  return {
    findExisting: (channelId, opening) =>
      guard(async () => {
        const channel = await publicationChannel(client, channelId);
        const recent = await channel.messages.fetch({ limit: RECENT_MESSAGES });
        return recent.find(message => isPublicationOf(asPosted(message), opening, client.user!.id))?.id ?? null;
      }),

    send: (channelId, opening) =>
      guard(async () => {
        const channel = await publicationChannel(client, channelId);
        const strip = await renderPackStrip(openedCards(opening)).catch(error => {
          console.error('[Activity] image de la publication de pack indisponible :', error);
          return null;
        });
        const message = await channel.send({
          components: [packPublication(opening, strip !== null)],
          files: strip ? [new AttachmentBuilder(strip, { name: publicationFileName(opening) })] : [],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
          nonce: opening.openingId,
          enforceNonce: true,
        });
        return message.id;
      }),
  };
}

let service: PackPublicationService | null = null;

export function packPublications(client: Client): PackPublicationService {
  service ??= new PackPublicationService({
    store: ActivityPackOpeningRepository,
    gateway: discordGateway(client),
    channelId: async () => (await PeakHuntersConfigRepository.get())?.activityPacksChannelId ?? null,
    announce: opening =>
      ActivityLiveService.announce({
        userId: opening.userId,
        tier: opening.tier,
        cards: openedCards(opening),
        origin: 'activity',
      }),
    report: async (opening, outcome) => {
      const message = `Ouverture de pack de <@${opening.userId}> non publiée : ${outcome.error}`;
      if (outcome.status === 'failed') await LogService.warning(message, LOG_OPTIONS);
      else await LogService.info(message, LOG_OPTIONS);
    },
    now: Date.now,
  });
  return service;
}
