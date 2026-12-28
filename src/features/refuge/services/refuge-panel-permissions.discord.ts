import { PermissionFlagsBits, type Client } from 'discord.js';

/** Sans *Joindre des fichiers*, Discord refuserait tout le panneau : il sort alors sans bannière. */
export function discordCanAttachFiles(client: Client): (guildId: string, channelId: string) => boolean {
  return (guildId, channelId) => {
    const guild = client.guilds.cache.get(guildId);
    const channel = guild?.channels.cache.get(channelId);
    const me = guild?.members.me;
    return Boolean(channel && me && channel.permissionsFor(me)?.has(PermissionFlagsBits.AttachFiles));
  };
}
