import { PermissionFlagsBits, type Client } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { createRlActivityBridge } from '../../../shared/rocket-league/rl-activity.bridge';
import { ActivityRocketLeagueService, type ActivityGuildAccess } from './activity-rocket-league.service';

export function discordGuildAccess(client: Client): ActivityGuildAccess {
  const guild = () => BotClient.getGuild() ?? client.guilds.cache.first();

  return {
    async isGuildMember(userId) {
      const target = guild();
      if (!target) return false;
      const member = target.members.cache.get(userId) ?? (await target.members.fetch(userId).catch(() => null));
      return member !== null;
    },

    async canViewChannel(userId, channelId) {
      const target = guild();
      if (!target) return false;
      const member = target.members.cache.get(userId) ?? (await target.members.fetch(userId).catch(() => null));
      if (!member) return false;
      const channel = target.channels.cache.get(channelId) ?? (await target.channels.fetch(channelId).catch(() => null));
      if (!channel) return false;
      return channel.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel) ?? false;
    },
  };
}

const services = new WeakMap<Client, ActivityRocketLeagueService>();

export function activityRocketLeagueService(client: Client): ActivityRocketLeagueService {
  let service = services.get(client);
  if (!service) {
    service = new ActivityRocketLeagueService({
      gateway: createRlActivityBridge(),
      access: discordGuildAccess(client),
      now: () => new Date(),
    });
    services.set(client, service);
  }
  return service;
}
