import { Events } from 'discord.js';
import type { BotClient } from '../../../bot/client';
import { getGuildId } from '../../../shared/guild';
import type { OverlayAvatars } from './overlay-avatars';
import { buildVoicePresence } from './voice-presence';
import { VoicePresenceHub } from './voice-presence.hub';
import { readVoiceRooms } from './voice-rooms.discord';

const PRESENCE_EVENTS = [
  Events.VoiceStateUpdate,
  Events.GuildMemberUpdate,
  Events.ChannelUpdate,
  Events.ChannelDelete,
  Events.GuildRoleUpdate,
  Events.UserUpdate,
] as const;

export function createVoicePresenceHub(client: BotClient, avatars: OverlayAvatars): VoicePresenceHub {
  const hub = new VoicePresenceHub(() => {
    const guild = client.guilds.cache.get(getGuildId());
    return buildVoicePresence(guild ? readVoiceRooms(guild, avatars) : [], new Date());
  });
  for (const event of PRESENCE_EVENTS) client.on(event, () => hub.changed());
  return hub;
}
