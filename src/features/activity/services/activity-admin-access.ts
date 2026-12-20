import { PermissionFlagsBits } from 'discord.js';

export interface GuildMemberPermissions {
  has(permission: bigint): boolean;
}

export interface AdminAccessDeps {
  configuredAdminIds(): ReadonlySet<string>;
  memberPermissions(guildId: string, userId: string): Promise<GuildMemberPermissions | null>;
}

const ADMIN_PERMISSIONS = [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild];

export function parseAdminIds(...sources: (string | undefined)[]): ReadonlySet<string> {
  return new Set(
    sources
      .flatMap(source => (source ?? '').split(','))
      .map(id => id.trim())
      .filter(id => /^\d{17,20}$/.test(id)),
  );
}

/** Un identifiant configuré ne dispense pas d'être sur le serveur : il dispense seulement de la permission Discord. */
export async function isGuildAdmin(userId: string, guildId: string | undefined, deps: AdminAccessDeps): Promise<boolean> {
  if (!guildId || !userId) return false;
  const permissions = await deps.memberPermissions(guildId, userId).catch(() => null);
  if (!permissions) return false;
  if (deps.configuredAdminIds().has(userId)) return true;
  return ADMIN_PERMISSIONS.some(permission => permissions.has(permission));
}
