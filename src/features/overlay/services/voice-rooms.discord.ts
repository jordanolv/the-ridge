import { PermissionFlagsBits, type Guild, type VoiceBasedChannel } from 'discord.js';
import type { VoiceRoomSource } from './voice-presence';

const AVATAR = { extension: 'png', size: 64, forceStatic: true } as const;

export function readVoiceRooms(guild: Guild): VoiceRoomSource[] {
  const everyone = guild.roles.everyone;
  return guild.channels.cache
    .filter((channel): channel is VoiceBasedChannel => channel.isVoiceBased())
    .map(channel => ({
      id: channel.id,
      name: channel.name,
      order: [channel.parent?.rawPosition ?? -1, channel.rawPosition] as [number, number],
      visibleToEveryone: channel.permissionsFor(everyone).has(PermissionFlagsBits.ViewChannel),
      members: channel.members.map(member => ({
        id: member.id,
        name: member.displayName,
        avatarUrl: member.displayAvatarURL(AVATAR),
        bot: member.user.bot,
      })),
    }));
}
