import { PermissionFlagsBits, type Client, type Guild, type GuildMember } from 'discord.js';
import type { SelfRoleGuild, SelfRoleMember } from './refuge-roles.types';

const REASON = 'Rôle en libre-service choisi depuis Le Refuge';

export function discordSelfRoleGuild(guild: Guild): SelfRoleGuild {
  const me = guild.members.me;
  return {
    id: guild.id,
    everyonePermissions: guild.roles.everyone.permissions.bitfield,
    botCanManageRoles: Boolean(me?.permissions.has(PermissionFlagsBits.ManageRoles)),
    botTopPosition: me?.roles.highest.position ?? 0,
    role(roleId) {
      const role = guild.roles.cache.get(roleId);
      return role ? { id: role.id, name: role.name, managed: role.managed, permissions: role.permissions.bitfield, position: role.position } : null;
    },
  };
}

/** Un rôle à la fois (PUT / DELETE sur ce seul rôle) : un tableau réécrirait toute la liste du membre et écraserait un changement concurrent. */
export function discordSelfRoleMember(member: GuildMember): SelfRoleMember {
  const held = new Set(member.roles.cache.keys());
  return {
    has: roleId => held.has(roleId),
    async add(roleId) {
      await member.roles.add(roleId, REASON);
      held.add(roleId);
    },
    async remove(roleId) {
      await member.roles.remove(roleId, REASON);
      held.delete(roleId);
    },
  };
}

export const discordSelfRoleLookup = (client: () => Client) => ({
  async guild(guildId: string): Promise<SelfRoleGuild | null> {
    const guild = client().guilds.cache.get(guildId);
    return guild ? discordSelfRoleGuild(guild) : null;
  },
  async member(guildId: string, userId: string): Promise<SelfRoleMember | null> {
    const guild = client().guilds.cache.get(guildId);
    const member = await guild?.members.fetch({ user: userId, force: true }).catch(() => null);
    return member ? discordSelfRoleMember(member) : null;
  },
});
