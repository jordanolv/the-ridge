import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import type {
  LoginFailure,
  OverlayDiscordGateway,
  OverlayMemberIdentity,
  OverlayMemberSessions,
  OverlaySessionEnd,
  OverlaySessionRecord,
  OverlaySessionStore,
} from '../overlay-member.types';

export const OVERLAY_MEMBER_SCOPE = 'overlay:member';
export const OVERLAY_LOGIN_SCOPE = 'overlay:login';
export const MEMBER_TOKEN_TTL_DAYS = 90;
export const LOGIN_STATE_TTL_S = 10 * 60;
const TICKET_TTL_MS = 2 * 60_000;
const DEPARTURE_MEMORY_MS = TICKET_TTL_MS + 60_000;
const MAX_PENDING_TICKETS = 200;
const SESSION_CACHE_MS = 60_000;
const ENDING_MEMORY_MS = 10 * 60_000;
const TOUCH_EVERY_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

const BASE64URL_32_BYTES = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;
const MIN_LOOPBACK_PORT = 1024;
const MAX_LOOPBACK_PORT = 65535;

export interface OverlayAuthDeps {
  sessions: OverlaySessionStore;
  discord: OverlayDiscordGateway;
  secret: () => string;
  clientId: () => string;
  redirectUri: () => string;
  log: (message: string) => Promise<void>;
  now: () => Date;
}

export type LoginStart = { ok: true; nonce: string; authorizeUrl: string } | { ok: false };

export interface LoginCallback {
  code?: unknown;
  state?: unknown;
  error?: unknown;
  cookieNonce: string | null;
}

export type LoginOutcome = { kind: 'invalid' } | { kind: 'loopback'; url: string; failure: LoginFailure | null };

export type Redeemed = { ok: true; token: string; expiresAt: string; name: string } | { ok: false };

interface LoginState {
  nonce: string;
  port: number;
  challenge: string;
}

interface PendingTicket {
  discordId: string;
  name: string;
  challenge: string;
  checkedFrom: number;
  expiresAt: number;
}

const randomToken = (bytes: number) => randomBytes(bytes).toString('base64url');
const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function loopbackPort(value: unknown): number | null {
  const port = typeof value === 'string' && /^\d{1,5}$/.test(value) ? Number(value) : NaN;
  return port >= MIN_LOOPBACK_PORT && port <= MAX_LOOPBACK_PORT ? port : null;
}

const loopbackUrl = (port: number, query: Record<string, string>) =>
  `http://127.0.0.1:${port}/callback?${new URLSearchParams(query).toString()}`;

/**
 * Connexion d'un membre depuis l'overlay : le code Discord est échangé ici (le secret client ne
 * quitte pas le bot), puis l'overlay reçoit un ticket à usage unique sur son port loopback et
 * l'échange contre son jeton en prouvant qu'il détient le vérificateur dont il a envoyé le hash.
 */
export class OverlayAuthService implements OverlayMemberSessions {
  private readonly endListeners = new Set<(ended: OverlaySessionEnd) => void>();
  private readonly ending = new Map<string, number>();
  private readonly sessionStarts = new WeakMap<OverlayMemberIdentity, number>();
  private readonly tickets = new Map<string, PendingTicket>();
  private readonly departures = new Map<string, number>();
  private revocations = 0;
  private readonly verified = new Map<string, { session: OverlaySessionRecord; until: number }>();

  constructor(private readonly deps: OverlayAuthDeps) {}

  startLogin(query: { port?: unknown; challenge?: unknown }): LoginStart {
    const port = loopbackPort(query.port);
    const challenge = typeof query.challenge === 'string' && BASE64URL_32_BYTES.test(query.challenge) ? query.challenge : null;
    if (port === null || challenge === null) return { ok: false };

    const nonce = randomToken(16);
    const state = jwt.sign({ scope: OVERLAY_LOGIN_SCOPE, nonce, port, challenge }, this.deps.secret(), { expiresIn: LOGIN_STATE_TTL_S });
    const params = new URLSearchParams({
      client_id: this.deps.clientId(),
      response_type: 'code',
      redirect_uri: this.deps.redirectUri(),
      scope: 'identify',
      state,
    });
    return { ok: true, nonce, authorizeUrl: `https://discord.com/oauth2/authorize?${params.toString()}` };
  }

  async completeLogin(callback: LoginCallback): Promise<LoginOutcome> {
    const state = this.readState(callback.state);
    if (!state || !callback.cookieNonce || !sameText(state.nonce, callback.cookieNonce)) return { kind: 'invalid' };
    const fail = (failure: LoginFailure): LoginOutcome => ({ kind: 'loopback', url: loopbackUrl(state.port, { error: failure }), failure });

    if (callback.error !== undefined || typeof callback.code !== 'string' || callback.code.length === 0) return fail('denied');

    const accessToken = await this.deps.discord.exchange(callback.code, this.deps.redirectUri()).catch(() => null);
    if (!accessToken) return fail('discord');
    const identity = await this.deps.discord.identify(accessToken).catch(() => null);
    this.deps.discord.revoke(accessToken).catch(() => undefined);
    if (!identity) return fail('discord');
    const checkedFrom = this.deps.now().getTime();
    if ((await this.deps.discord.isMember(identity.id).catch(() => null)) !== true) return fail('not_member');
    if (this.departedSince(identity.id, checkedFrom)) return fail('not_member');

    const ticket = this.issueTicket({ discordId: identity.id, name: identity.displayName, challenge: state.challenge, checkedFrom });
    return { kind: 'loopback', url: loopbackUrl(state.port, { ticket }), failure: null };
  }

  async redeem(body: { ticket?: unknown; verifier?: unknown }): Promise<Redeemed> {
    if (typeof body.ticket !== 'string' || typeof body.verifier !== 'string' || !VERIFIER.test(body.verifier)) return { ok: false };
    const pending = this.tickets.get(body.ticket);
    if (!pending) return { ok: false };
    this.tickets.delete(body.ticket);
    if (pending.expiresAt <= this.deps.now().getTime() || !sameText(sha256(body.verifier), pending.challenge)) return { ok: false };

    const now = this.deps.now();
    const session: OverlaySessionRecord = {
      sessionId: randomToken(18),
      discordId: pending.discordId,
      name: pending.name,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + MEMBER_TOKEN_TTL_DAYS * DAY_MS),
      revokedAt: null,
    };
    await this.deps.sessions.create(session);
    if (this.departedSince(session.discordId, pending.checkedFrom)) {
      await this.revokeSession(session.sessionId);
      return { ok: false };
    }
    const token = jwt.sign(
      { scope: OVERLAY_MEMBER_SCOPE, sub: session.discordId, jti: session.sessionId },
      this.deps.secret(),
      { expiresIn: `${MEMBER_TOKEN_TTL_DAYS}d` },
    );
    await this.deps.log(`Overlay : <@${session.discordId}> s'est connecté.`).catch(() => undefined);
    return { ok: true, token, expiresAt: session.expiresAt.toISOString(), name: session.name };
  }

  async authenticate(token: string | undefined): Promise<OverlayMemberIdentity | null> {
    if (!token) return null;
    let claims: { scope?: unknown; sub?: unknown; jti?: unknown };
    try {
      const payload = jwt.verify(token, this.deps.secret());
      if (typeof payload !== 'object') return null;
      claims = payload;
    } catch {
      return null;
    }
    if (claims.scope !== OVERLAY_MEMBER_SCOPE || typeof claims.sub !== 'string' || typeof claims.jti !== 'string') return null;

    const session = await this.session(claims.jti);
    const now = this.deps.now();
    if (!session || session.discordId !== claims.sub || session.revokedAt || session.expiresAt <= now) return null;
    if (this.ended(session.sessionId, session.discordId, session.createdAt.getTime())) return null;
    if (now.getTime() - session.lastSeenAt.getTime() >= TOUCH_EVERY_MS) {
      session.lastSeenAt = now;
      this.deps.sessions.touch(session.sessionId, now).catch(() => undefined);
    }
    const identity = { sessionId: session.sessionId, discordId: session.discordId, expiresAt: session.expiresAt };
    this.sessionStarts.set(identity, session.createdAt.getTime());
    return identity;
  }

  /**
   * Une révocation est annoncée avant son écriture en base : une requête authentifiée pendant
   * cette écriture a pu lire la session encore valide. Ce test synchrone la rattrape.
   */
  isEnded(identity: OverlayMemberIdentity): boolean {
    return this.ended(identity.sessionId, identity.discordId, this.sessionStarts.get(identity) ?? 0);
  }
  onSessionEnded(listener: (ended: OverlaySessionEnd) => void): () => void {
    this.endListeners.add(listener);
    return () => this.endListeners.delete(listener);
  }

  async logout(identity: OverlayMemberIdentity): Promise<void> {
    await this.revokeSession(identity.sessionId);
    await this.deps.log(`Overlay : <@${identity.discordId}> s'est déconnecté.`).catch(() => undefined);
  }

  async revokeSession(sessionId: string): Promise<boolean> {
    this.markEnding(sessionId);
    this.revocations++;
    this.verified.delete(sessionId);
    this.announceEnd({ sessionId });
    try {
      return await this.deps.sessions.revoke(sessionId, this.deps.now());
    } catch (error) {
      this.ending.delete(sessionId);
      throw error;
    } finally {
      this.revocations++;
      this.verified.delete(sessionId);
    }
  }

  async revokeMember(discordId: string): Promise<number> {
    const now = this.deps.now().getTime();
    for (const [member, at] of this.departures) {
      if (at <= now - DEPARTURE_MEMORY_MS) this.departures.delete(member);
    }
    this.departures.set(discordId, now);
    for (const [ticket, pending] of this.tickets) {
      if (pending.discordId === discordId) this.tickets.delete(ticket);
    }
    this.revocations++;
    this.forgetMember(discordId);
    this.announceEnd({ discordId });
    try {
      return (await this.deps.sessions.revokeMember(discordId, this.deps.now())).length;
    } finally {
      this.revocations++;
      this.forgetMember(discordId);
    }
  }

  private markEnding(sessionId: string): void {
    const now = this.deps.now().getTime();
    for (const [id, since] of this.ending) {
      if (since <= now - ENDING_MEMORY_MS) this.ending.delete(id);
    }
    this.ending.set(sessionId, now);
  }

  private ended(sessionId: string, discordId: string, sessionStart: number): boolean {
    return this.ending.has(sessionId) || this.departedSince(discordId, sessionStart);
  }

  private announceEnd(ended: OverlaySessionEnd): void {
    for (const listener of this.endListeners) listener(ended);
  }

  private forgetMember(discordId: string): void {
    for (const [sessionId, entry] of this.verified) {
      if (entry.session.discordId === discordId) this.verified.delete(sessionId);
    }
  }

  listSessions(): Promise<OverlaySessionRecord[]> {
    return this.deps.sessions.listActive(this.deps.now());
  }

  private readState(raw: unknown): LoginState | null {
    if (typeof raw !== 'string') return null;
    try {
      const payload = jwt.verify(raw, this.deps.secret());
      if (typeof payload !== 'object' || payload.scope !== OVERLAY_LOGIN_SCOPE) return null;
      const { nonce, port, challenge } = payload as Record<string, unknown>;
      if (typeof nonce !== 'string' || typeof challenge !== 'string' || !BASE64URL_32_BYTES.test(challenge)) return null;
      const checkedPort = loopbackPort(String(port));
      return checkedPort === null ? null : { nonce, port: checkedPort, challenge };
    } catch {
      return null;
    }
  }

  private departedSince(discordId: string, issuedAt: number): boolean {
    const at = this.departures.get(discordId);
    return at !== undefined && at >= issuedAt;
  }

  private issueTicket(entry: Omit<PendingTicket, 'expiresAt'>): string {
    const now = this.deps.now().getTime();
    for (const [ticket, pending] of this.tickets) {
      if (pending.expiresAt <= now) this.tickets.delete(ticket);
    }
    if (this.tickets.size >= MAX_PENDING_TICKETS) {
      const oldest = this.tickets.keys().next().value;
      if (oldest !== undefined) this.tickets.delete(oldest);
    }
    const ticket = randomToken(32);
    this.tickets.set(ticket, { ...entry, expiresAt: now + TICKET_TTL_MS });
    return ticket;
  }

  private async session(sessionId: string): Promise<OverlaySessionRecord | null> {
    const now = this.deps.now().getTime();
    const cached = this.verified.get(sessionId);
    if (cached && cached.until > now) return cached.session;
    const epoch = this.revocations;
    const session = await this.deps.sessions.find(sessionId);
    if (session && !session.revokedAt && (await this.deps.discord.isMember(session.discordId).catch(() => null)) === false) {
      await this.revokeMember(session.discordId);
      return null;
    }
    if (session && epoch === this.revocations) this.verified.set(sessionId, { session, until: now + SESSION_CACHE_MS });
    else this.verified.delete(sessionId);
    return session;
  }
}
