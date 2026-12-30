import { DiscordAPIError, MessageFlags } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { LOG_FEATURE } from '../rocket-league.constants';
import { RlDiscordGateway, StoredTournament } from '../rocket-league.types';
import { LogService } from '../../../shared/logs/logs.service';
import { describeError } from '../../../shared/utils/describe-error';
import { RlTournamentRepository } from '../repositories/rl-tournament.repository';
import { tournamentComponents } from './rl-views';
import { shopMessage } from './rl-shop.views';
import { RlChannelDirectory, reopenArchivedThread } from './rl-channels';
import { shopThumbnail } from './rl-shop.logo';
import { contextualTargetOf, withRefugeContextualButtons } from '../../../shared/refuge/refuge-contextual-buttons';

export const rlChannels = new RlChannelDirectory(
  () => BotClient.getGuild(),
  (threadName, error) => LogService.warning(`Le post « ${threadName} » n'a pas pu être désarchivé avant l'envoi (${String(error)})`, {
    feature: LOG_FEATURE, title: 'Post RL archivé',
  }).catch(() => {}),
);

const notifiedRoles = (tournament: StoredTournament) =>
  tournament.announcementRoleId && !tournament.test ? [tournament.announcementRoleId] : [];

const IGNORED_SYNC_CODES = new Set([10003, 10008, 50001, 50013]);
const syncQueues = new Map<string, Promise<void>>();

export async function editTournamentAnnouncement(
  tournament: StoredTournament | null,
  fetchChannel: (channelId: string) => Promise<{
    isThread(): boolean;
    isSendable(): boolean;
    archived?: boolean | null;
    name?: string;
    setArchived?: (archived: boolean, reason?: string) => Promise<unknown>;
    messages: { edit(messageId: string, payload: unknown): Promise<unknown> };
  } | null>,
  onUnexpectedError: (error: unknown) => void = () => {},
): Promise<boolean> {
  if (!tournament || tournament.announcementDeleted || !tournament.announcementChannelId || !tournament.announcementMessageId) {
    return false;
  }
  const channel = await fetchChannel(tournament.announcementChannelId).catch(() => null);
  if (!channel || !channel.isSendable()) return false;
  try {
    await reopenArchivedThread(channel as Parameters<typeof reopenArchivedThread>[0]);
    await channel.messages.edit(tournament.announcementMessageId, {
      components: tournamentComponents(tournament, { includeActivityButton: !channel.isThread() }),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  } catch (error) {
    if (error instanceof DiscordAPIError && IGNORED_SYNC_CODES.has(Number(error.code))) return false;
    onUnexpectedError(error);
    return false;
  }
}

export function syncTournamentAnnouncement(tournamentId: string): Promise<void> {
  const next = (syncQueues.get(tournamentId) ?? Promise.resolve()).then(async () => {
    const latest = await RlTournamentRepository.findById(tournamentId).catch(() => null);
    await editTournamentAnnouncement(
      latest,
      async (channelId) => {
        const guild = BotClient.getGuild();
        if (!guild) return null;
        const channel = await guild.client.channels.fetch(channelId).catch(() => null);
        if (!channel || channel.isDMBased() || channel.guildId !== guild.id || !channel.isSendable()) return null;
        return channel as unknown as Parameters<typeof editTournamentAnnouncement>[1] extends (id: string) => Promise<infer C> ? C : never;
      },
      (error) => {
        void LogService.warning(`Annonce tournoi RL non mise à jour depuis l'Activity (${tournamentId}) : ${describeError(error)}`, {
          feature: LOG_FEATURE,
          title: 'Synchro annonce RL',
        }).catch(() => {});
      },
    );
  });
  const settled = next.catch(() => undefined);
  syncQueues.set(tournamentId, settled);
  void settled.then(() => {
    if (syncQueues.get(tournamentId) === settled) syncQueues.delete(tournamentId);
  });
  return next;
}

export const RlDiscord: RlDiscordGateway = {
  async postTournament(channelId, tournament) {
    const channel = await rlChannels.openForPosting(channelId, 'reminders');
    const message = await channel.send({
      components: tournamentComponents(tournament, { includeActivityButton: !channel.isThread() }),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [], roles: notifiedRoles(tournament) },
    });
    return message.id;
  },

  deleteMessage: (channelId, messageId) => rlChannels.deleteMessage(channelId, messageId),

  async postShop(channelId, view) {
    const channel = await rlChannels.openForPosting(channelId, 'shop');
    const message = shopMessage(view, shopThumbnail(channel.client), { includeActivityButton: !channel.isThread() });
    await channel.send({
      ...message,
      components: await withRefugeContextualButtons(message.components, 'rl-shop', contextualTargetOf(channel)),
      allowedMentions: { parse: [] },
    });
  },
};
