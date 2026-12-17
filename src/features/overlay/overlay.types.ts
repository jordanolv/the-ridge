export interface VoicePresenceMember {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface VoicePresenceChannel {
  id: string;
  name: string;
  members: VoicePresenceMember[];
}

export interface VoicePresence {
  total: number;
  channels: VoicePresenceChannel[];
  updatedAt: string;
}

export type VoiceCount = Pick<VoicePresence, 'total' | 'updatedAt'>;
