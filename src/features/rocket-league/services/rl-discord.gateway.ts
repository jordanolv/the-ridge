import { MessageFlags } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { LOG_FEATURE } from '../rocket-league.constants';
import { RlDiscordGateway } from '../rocket-league.types';
import { LogService } from '../../../shared/logs/logs.service';
import { reminderMessages, tournamentComponents } from './rl-views';
import { shopMessage } from './rl-shop.views';

async function sendableChannel(channelId: string) {
  const guild = BotClient.getGuild();
  if (!guild) throw new Error('Serveur Discord indisponible');
  const channel = await guild.client.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.isDMBased() || channel.guildId !== guild.id || !channel.isTextBased() || !('send' in channel)) {
    throw new Error(`Salon ${channelId} introuvable`);
  }
  return channel;
}

export const RlDiscord: RlDiscordGateway = {
  async postTournament(channelId, tournament) {
    const channel = await sendableChannel(channelId);
    const message = await channel.send({
      components: tournamentComponents(tournament),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return message.id;
  },

  async postReminder(channelId, tournament, reminder) {
    const channel = await sendableChannel(channelId);
    const [first, ...continuations] = reminderMessages(tournament, reminder);
    const replyToAnnouncement = tournament.announcementMessageId && tournament.announcementChannelId === channelId
      ? { reply: { messageReference: tournament.announcementMessageId, failIfNotExists: false } }
      : {};
    await channel.send({
      content: first.content,
      allowedMentions: { users: first.userIds, roles: first.roleIds },
      ...replyToAnnouncement,
    });
    // Le premier message est parti : relancer tout le rappel renotifierait ses inscrits.
    for (const message of continuations) {
      try {
        await channel.send({ content: message.content, allowedMentions: { users: message.userIds, roles: message.roleIds } });
      } catch (error) {
        LogService.error(`${tournament.title} : ${message.userIds.length} inscrits non prévenus (${String(error)})`, {
          feature: LOG_FEATURE, title: 'Suite de rappel RL échouée',
        }).catch(() => {});
      }
    }
  },

  async postShop(channelId, view) {
    const channel = await sendableChannel(channelId);
    await channel.send({ ...shopMessage(view), allowedMentions: { parse: [] } });
  },
};
