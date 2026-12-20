import { AttachmentBuilder, DiscordAPIError, MessageFlags, PermissionFlagsBits, type Client, type Message, type SendableChannels } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { peakHuntersPublicationTarget } from '../../../shared/refuge/peak-hunters-channel';
import { ActivityPackOpeningRepository } from '../repositories/activity-pack-opening.repository';
import { ActivityLiveService } from './activity-live.service';
import { openedCards } from './opening-cards';
import {
  PackPublicationService,
  PublicationRefusedError,
  type ExistingPublicationCheck,
  type PackPublicationGateway,
} from './pack-publication.service';
import { isPublicationOf, packPublication, publicationFileName, type PostedMessage } from './pack-publication.view';
import type { PackOpeningRecord } from './pack-opening.store';

export const HISTORY_PAGE_SIZE = 100;
export const MAX_HISTORY_PAGES = 10;
const LOG_OPTIONS = { feature: 'activity', title: '📦 Publication des packs' };

/** Une requête refusée (4xx hors limite de débit) le sera encore : inutile de réessayer. */
const isDefinitive = (error: unknown) => error instanceof DiscordAPIError && error.status >= 400 && error.status < 500 && error.status !== 429;

export interface HistoryMessage extends PostedMessage {
  id: string;
}

const SNOWFLAKE = /^\d+$/;

function isOlderMessage(candidate: HistoryMessage, current: HistoryMessage): boolean {
  if (candidate.createdAt !== current.createdAt) return candidate.createdAt < current.createdAt;
  if (SNOWFLAKE.test(candidate.id) && SNOWFLAKE.test(current.id)) return BigInt(candidate.id) < BigInt(current.id);
  return false;
}

export async function findExistingPublication(
  fetchPage: (before: string | undefined, limit: number) => Promise<HistoryMessage[]>,
  opening: PackOpeningRecord,
  botId: string,
  options: { pageSize?: number; maxPages?: number } = {},
): Promise<ExistingPublicationCheck> {
  const pageSize = options.pageSize ?? HISTORY_PAGE_SIZE;
  const maxPages = options.maxPages ?? MAX_HISTORY_PAGES;
  const floor = opening.createdAt.getTime();
  let before: string | undefined;
  let scanned = 0;

  for (let page = 0; page < maxPages; page++) {
    const messages = await fetchPage(before, pageSize);
    if (messages.length === 0) return { status: 'absent' };

    scanned += messages.length;
    const match = messages.find(message => isPublicationOf(message, opening, botId));
    if (match) return { status: 'found', messageId: match.id };

    const oldest = messages.reduce((min, message) => (isOlderMessage(message, min) ? message : min));
    if (oldest.createdAt < floor) return { status: 'absent' };
    if (messages.length < pageSize) return { status: 'absent' };
    if (oldest.id === before) return { status: 'uncertain', scanned };
    before = oldest.id;
  }

  return { status: 'uncertain', scanned };
}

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

function mediaFileName(url: string): string | null {
  const clean = url.split(/[?#]/, 1)[0];
  const name = clean.slice(clean.lastIndexOf('/') + 1);
  return name || null;
}

/** En Components V2, Discord déplace les fichiers d'une MediaGallery dans `media.url` et vide `message.attachments`. */
function mediaAttachmentNames(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(mediaAttachmentNames);
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) => {
    if (key === 'media' && value && typeof value === 'object' && 'url' in value && typeof value.url === 'string') {
      const name = mediaFileName(value.url);
      return name ? [name] : [];
    }
    return mediaAttachmentNames(value);
  });
}

export function extractHistoryMessage(message: {
  id: string;
  authorId: string;
  createdAt: number;
  attachmentNames: string[];
  componentsJson: unknown[];
}): HistoryMessage {
  const attachmentNames = [...new Set([...message.attachmentNames, ...mediaAttachmentNames(message.componentsJson)])];
  return {
    id: message.id,
    authorId: message.authorId,
    createdAt: message.createdAt,
    attachmentNames,
    text: textContents(message.componentsJson).join('\n'),
  };
}

const asHistoryMessage = (message: Message): HistoryMessage =>
  extractHistoryMessage({
    id: message.id,
    authorId: message.author.id,
    createdAt: message.createdTimestamp,
    attachmentNames: message.attachments.map(attachment => attachment.name),
    componentsJson: message.components.map(component => component.toJSON()),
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
        return findExistingPublication(
          async (before, limit) => {
            const fetched = await channel.messages.fetch(before ? { limit, before } : { limit });
            return [...fetched.values()].map(asHistoryMessage);
          },
          opening,
          client.user!.id,
        );
      }),

    send: (channelId, opening) =>
      guard(async () => {
        const channel = await publicationChannel(client, channelId);
        const strip = await peakHuntersGateway.renderPackStrip(openedCards(opening)).catch(error => {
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
    channelId: async opening => (await peakHuntersPublicationTarget(opening.guildId)).channelId,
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
