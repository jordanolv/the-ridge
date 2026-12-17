import { PermissionFlagsBits, type Guild, type VoiceBasedChannel } from 'discord.js';
import type { OverlayAvatars } from './overlay-avatars';
import { AVATAR_FORMAT } from './overlay-avatars.discord';
import type { VoiceRoomSource } from './voice-presence';

export function readVoiceRooms(guild: Guild, avatars: OverlayAvatars): VoiceRoomSource[] {
  const everyone = guild.roles.everyone;
  return guild.channels.cache
    .filter((channel): channel is VoiceBasedChannel => channel.isVoiceBased())
    .map(channel => ({
      name: channel.name,
      order: [channel.parent?.rawPosition ?? -1, channel.rawPosition] as [number, number],
      visibleToEveryone: channel.permissionsFor(everyone).has(PermissionFlagsBits.ViewChannel),
      members: channel.members.map(member => ({
        name: member.displayName,
        avatar: avatars.keyFor(member.displayAvatarURL(AVATAR_FORMAT)),
        bot: member.user.bot,
      })),
    }));
}
