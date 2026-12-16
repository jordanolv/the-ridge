import { MessageFlags } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { RlDiscordGateway } from '../rocket-league.types';
import { reminderContent, tournamentComponents } from './rl-views';
import { shopMessages } from './rl-shop.views';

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

  async postReminder(channelId, tournament, roleId) {
    const channel = await sendableChannel(channelId);
    await channel.send({
      content: reminderContent(tournament, roleId),
      allowedMentions: { users: tournament.participants, roles: roleId ? [roleId] : [] },
      ...(tournament.announcementMessageId && tournament.announcementChannelId === channelId
        ? { reply: { messageReference: tournament.announcementMessageId, failIfNotExists: false } }
        : {}),
    });
  },

  async postShop(channelId, post) {
    const channel = await sendableChannel(channelId);
    for (const message of shopMessages(post)) {
      await channel.send({ ...message, allowedMentions: { parse: [] } });
    }
  },
};
