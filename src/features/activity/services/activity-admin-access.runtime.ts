import type { Client } from 'discord.js';
import { isGuildAdmin, parseAdminIds, type AdminAccessDeps } from './activity-admin-access';

export function adminAccessDeps(client: Client): AdminAccessDeps {
  return {
    configuredAdminIds: () => parseAdminIds(process.env.OWNER_DISCORD_ID, process.env.OWNER_ID, process.env.ADMIN_USER_IDS),
    memberPermissions: async (guildId, userId) => {
      const guild = client.guilds.cache.get(guildId);
      const member = guild ? await guild.members.fetch(userId).catch(() => null) : null;
      return member?.permissions ?? null;
    },
  };
}

export function isActivityAdmin(client: Client, userId: string): Promise<boolean> {
  return isGuildAdmin(userId, process.env.GUILD_ID, adminAccessDeps(client));
}
