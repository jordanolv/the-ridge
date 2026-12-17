import type { DiscordIdentity } from '../../shared/discord-oauth';

export interface OverlaySessionRecord {
  sessionId: string;
  discordId: string;
  name: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface OverlaySessionStore {
  create(session: OverlaySessionRecord): Promise<void>;
  find(sessionId: string): Promise<OverlaySessionRecord | null>;
  touch(sessionId: string, at: Date): Promise<void>;
  revoke(sessionId: string, at: Date): Promise<boolean>;
  revokeMember(discordId: string, at: Date): Promise<string[]>;
  listActive(now: Date): Promise<OverlaySessionRecord[]>;
}

export interface OverlayDiscordGateway {
  exchange(code: string, redirectUri: string): Promise<string | null>;
  identify(accessToken: string): Promise<DiscordIdentity | null>;
  revoke(accessToken: string): Promise<void>;
  isMember(discordId: string): Promise<boolean>;
}

export interface OverlayMemberIdentity {
  sessionId: string;
  discordId: string;
}

export type LoginFailure = 'denied' | 'not_member' | 'discord';
