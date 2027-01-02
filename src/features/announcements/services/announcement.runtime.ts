import { PermissionFlagsBits, type Client } from 'discord.js';
import { getOwnerDiscordId } from '../../../shared/config/branding';
import { LogService } from '../../../shared/logs/logs.service';
import { defaultBanner, downloadBanner } from './announcement-banner';
import { AnnouncementDraftStore, DraftStore, type AnnouncementBatch } from './announcement-drafts';
import { ANNOUNCEMENT_CHANNEL_TYPES, type AnnouncementChannel, type AnnouncementDeps } from './announcement-flow';

const drafts = new AnnouncementDraftStore();
const batches = new DraftStore<AnnouncementBatch>();

async function announcementChannel(client: Client, guildId: string, channelId: string): Promise<AnnouncementChannel | null> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.isDMBased() || channel.guildId !== guildId) return null;
  if (!(ANNOUNCEMENT_CHANNEL_TYPES as readonly number[]).includes(channel.type) || !channel.isSendable()) return null;
  const me = channel.guild.members.me;
  const permissions = me ? channel.permissionsFor(me) : null;
  return {
    canPost: Boolean(permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])),
    canAttach: Boolean(permissions?.has(PermissionFlagsBits.AttachFiles)),
    send: async payload => channel.send(payload),
  };
}

const warnMissingBanner = (file: string) => (error: unknown) =>
  void LogService.warning(`Bannière d’annonce « ${file} » illisible, annonce envoyée sans : ${(error as Error).message}`, {
    feature: 'announcements',
    title: 'Annonces',
  }).catch(() => {});

export function announcementDeps(client: Client): AnnouncementDeps {
  return {
    drafts,
    batches,
    ownerId: getOwnerDiscordId,
    channel: (guildId, channelId) => announcementChannel(client, guildId, channelId),
    download: url => downloadBanner(url),
    defaultBanner: file => defaultBanner(file, warnMissingBanner(file)),
    published: (draft, url) =>
      LogService.info(`<@${draft.userId}> a publié une annonce (${draft.templateId}) dans <#${draft.channelId}> : ${url}`, {
        feature: 'announcements',
        title: 'Annonce publiée',
      }),
  };
}
