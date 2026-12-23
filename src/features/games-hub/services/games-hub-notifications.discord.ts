import type { GuildMember } from 'discord.js';
import type { NotificationMember } from './games-hub-notifications.service';

const REASON = 'Notifications choisies depuis le salon des jeux';

export function discordNotificationMember(member: GuildMember): NotificationMember {
  const held = new Set(member.roles.cache.keys());
  return {
    roleExists: roleId => member.guild.roles.cache.has(roleId),
    hasRole: roleId => held.has(roleId),
    async addRole(roleId) {
      await member.roles.add(roleId, REASON);
      held.add(roleId);
    },
    async removeRole(roleId) {
      await member.roles.remove(roleId, REASON);
      held.delete(roleId);
    },
  };
}
