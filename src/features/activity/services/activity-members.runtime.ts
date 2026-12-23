import type { Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import type { ActivityMembers } from './activity-members';

export function guildMembers(client: Client): ActivityMembers {
  return {
    async find(userId) {
      const guild = client.guilds.cache.get(getGuildId());
      const member = await guild?.members.fetch(userId).catch(() => null);
      if (!member || member.user.bot) return null;
      return { id: member.id, username: member.user.username, displayName: member.displayName };
    },
  };
}
