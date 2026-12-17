import { createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import type { OverlayDiscordGateway, OverlaySessionRecord, OverlaySessionStore } from '../overlay-member.types';
import { MEMBER_TOKEN_TTL_DAYS, OVERLAY_MEMBER_SCOPE, OverlayAuthService } from '../services/overlay-auth.service';

export const TEST_SECRET = 'secret-de-test';
export const REDIRECT_URI = 'https://bot.test/api/overlay/auth/callback';

export class MemorySessions implements OverlaySessionStore {
  readonly sessions: OverlaySessionRecord[] = [];
  finds = 0;
  unreachable = false;

  async create(session: OverlaySessionRecord) {
    this.sessions.push({ ...session });
  }

  async find(sessionId: string) {
    this.finds++;
    if (this.unreachable) throw new Error('base injoignable');
    const found = this.sessions.find(session => session.sessionId === sessionId);
    return found ? { ...found } : null;
  }

  async touch(sessionId: string, at: Date) {
    const found = this.sessions.find(session => session.sessionId === sessionId);
    if (found) found.lastSeenAt = at;
  }

  async revoke(sessionId: string, at: Date) {
    const found = this.sessions.find(session => session.sessionId === sessionId && !session.revokedAt);
    if (found) found.revokedAt = at;
    return Boolean(found);
  }

  async revokeMember(discordId: string, at: Date) {
    const active = this.sessions.filter(session => session.discordId === discordId && !session.revokedAt);
    for (const session of active) session.revokedAt = at;
    return active.map(session => session.sessionId);
  }

  async listActive(now: Date) {
    return this.sessions.filter(session => !session.revokedAt && session.expiresAt > now);
  }
}

export class FakeDiscord implements OverlayDiscordGateway {
  readonly users = new Map<string, { id: string; name: string }>();
  readonly members = new Set<string>();
  readonly unreachable = new Set<string>();
  readonly exchanged: { code: string; redirectUri: string }[] = [];
  readonly revoked: string[] = [];

  user(code: string, id: string, name: string, member = true) {
    this.users.set(code, { id, name });
    if (member) this.members.add(id);
  }

  async exchange(code: string, redirectUri: string) {
    this.exchanged.push({ code, redirectUri });
    return this.users.has(code) ? `access-${code}` : null;
  }

  async identify(accessToken: string) {
    const user = this.users.get(accessToken.replace(/^access-/, ''));
    return user ? { id: user.id, username: user.name.toLowerCase(), displayName: user.name } : null;
  }

  async revoke(accessToken: string) {
    this.revoked.push(accessToken);
  }

  async isMember(discordId: string): Promise<boolean | null> {
    if (this.unreachable.has(discordId)) return null;
    return this.members.has(discordId);
  }
}

export interface AuthHarness {
  auth: OverlayAuthService;
  sessions: MemorySessions;
  discord: FakeDiscord;
  logs: string[];
  clock: { now: Date };
}

export function authHarness(): AuthHarness {
  const sessions = new MemorySessions();
  const discord = new FakeDiscord();
  const logs: string[] = [];
  const clock = { now: new Date('2026-12-17T20:00:00.000Z') };
  const auth = new OverlayAuthService({
    sessions,
    discord,
    secret: () => TEST_SECRET,
    clientId: () => 'client-test',
    redirectUri: () => REDIRECT_URI,
    log: async message => {
      logs.push(message);
    },
    now: () => clock.now,
  });
  return { auth, sessions, discord, logs, clock };
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export async function memberSession(h: AuthHarness, discordId: string): Promise<{ token: string; sessionId: string }> {
  const sessionId = randomBytes(18).toString('base64url');
  const now = h.clock.now;
  h.discord.members.add(discordId);
  await h.sessions.create({
    sessionId,
    discordId,
    name: discordId,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + MEMBER_TOKEN_TTL_DAYS * 86_400_000),
    revokedAt: null,
  });
  const token = jwt.sign({ scope: OVERLAY_MEMBER_SCOPE, sub: discordId, jti: sessionId }, TEST_SECRET, { expiresIn: `${MEMBER_TOKEN_TTL_DAYS}d` });
  return { token, sessionId };
}
