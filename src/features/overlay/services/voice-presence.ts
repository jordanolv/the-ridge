import type { OverlayMember, VoicePresence } from '../overlay.types';

export interface VoiceRoomSource {
  name: string;
  order: [category: number, channel: number];
  visibleToEveryone: boolean;
  members: Array<OverlayMember & { bot: boolean }>;
}

const byOrder = (a: VoiceRoomSource, b: VoiceRoomSource) => a.order[0] - b.order[0] || a.order[1] - b.order[1];
const byName = (a: OverlayMember, b: OverlayMember) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });

export function buildVoicePresence(rooms: VoiceRoomSource[], now: Date): VoicePresence {
  const channels = rooms
    .filter(room => room.visibleToEveryone)
    .sort(byOrder)
    .map(room => ({
      name: room.name,
      members: room.members
        .filter(member => !member.bot)
        .map(({ name, avatar }) => ({ name, avatar }))
        .sort(byName),
    }))
    .filter(channel => channel.members.length > 0);

  return {
    total: channels.reduce((sum, channel) => sum + channel.members.length, 0),
    channels,
    updatedAt: now.toISOString(),
  };
}

export function presenceSignature(presence: VoicePresence): string {
  return JSON.stringify(presence.channels);
}
