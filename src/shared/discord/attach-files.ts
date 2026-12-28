import { PermissionFlagsBits, type Client, type GuildBasedChannel } from 'discord.js';

/** Sans *Joindre des fichiers*, Discord refuserait tout le message : il sort alors sans bannière. */
export function botCanAttachFiles(channel: GuildBasedChannel | null | undefined): boolean {
  const me = channel?.guild.members.me;
  return Boolean(channel && me && channel.permissionsFor(me)?.has(PermissionFlagsBits.AttachFiles));
}

export function discordCanAttachFiles(client: Client): (guildId: string, channelId: string) => boolean {
  return (guildId, channelId) => botCanAttachFiles(client.guilds.cache.get(guildId)?.channels.cache.get(channelId));
}
