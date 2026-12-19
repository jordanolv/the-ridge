import { MessageFlags } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { LOG_FEATURE } from '../rocket-league.constants';
import { RlDiscordGateway, StoredTournament } from '../rocket-league.types';
import { LogService } from '../../../shared/logs/logs.service';
import { tournamentComponents } from './rl-views';
import { shopMessage } from './rl-shop.views';
import { RlChannelDirectory } from './rl-channels';
import { shopLogo } from './rl-shop.logo';

export const rlChannels = new RlChannelDirectory(
  () => BotClient.getGuild(),
  (threadName, error) => LogService.warning(`Le post « ${threadName} » n'a pas pu être désarchivé avant l'envoi (${String(error)})`, {
    feature: LOG_FEATURE, title: 'Post RL archivé',
  }).catch(() => {}),
);

const notifiedRoles = (tournament: StoredTournament) =>
  tournament.announcementRoleId && !tournament.test ? [tournament.announcementRoleId] : [];

export const RlDiscord: RlDiscordGateway = {
  async postTournament(channelId, tournament) {
    const channel = await rlChannels.openForPosting(channelId, 'reminders');
    const message = await channel.send({
      components: tournamentComponents(tournament),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [], roles: notifiedRoles(tournament) },
    });
    return message.id;
  },

  deleteMessage: (channelId, messageId) => rlChannels.deleteMessage(channelId, messageId),

  async postShop(channelId, view) {
    const channel = await rlChannels.openForPosting(channelId, 'shop');
    await channel.send({ ...shopMessage(view, await shopLogo()), allowedMentions: { parse: [] } });
  },
};
