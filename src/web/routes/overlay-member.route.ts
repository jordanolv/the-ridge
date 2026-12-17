import { Router, Request, Response, NextFunction } from 'express';
import { bearerToken, requireAdmin } from '../auth';
import { rateLimited, type WindowLimit } from '../rate-limit';
import type { BotClient } from '../../bot/client';
import type { OverlayLoginResult, OverlayProfile } from '../../features/overlay/overlay.types';
import type { OverlayMemberIdentity } from '../../features/overlay/overlay-member.types';
import { cachedPerKey } from '../../features/overlay/services/cached-for';
import type { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import { LOGIN_STATE_TTL_S, OverlayAuthService } from '../../features/overlay/services/overlay-auth.service';
import { createOverlayAuthService, overlayRedirectUri } from '../../features/overlay/services/overlay-auth.runtime';
import { createOverlayProfileSource } from './overlay-profile.source';

const LOGIN_COOKIE = 'ridge_overlay_login';
const LOGIN_COOKIE_PATH = '/api/overlay/auth';
const PROFILE_TTL_MS = 30_000;
const PROFILE_CACHE_KEYS = 200;

export interface OverlayMemberLimits {
  start: WindowLimit;
  callback: WindowLimit;
  redeem: WindowLimit;
}

const LIMITS: OverlayMemberLimits = {
  start: { limit: 30, windowMs: 60_000 },
  callback: { limit: 30, windowMs: 60_000 },
  redeem: { limit: 30, windowMs: 60_000 },
};

export interface OverlayMemberRouteDeps {
  auth: OverlayAuthService;
  profile: (discordId: string) => Promise<OverlayProfile>;
  limits: OverlayMemberLimits;
  secureCookie: () => boolean;
}

function page(res: Response, status: number, title: string, message: string): void {
  res
    .status(status)
    .set({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    })
    .send(
      `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${title}</title>` +
        '<body style="font-family:Segoe UI,sans-serif;background:#161a22;color:#eef1f6;display:grid;place-items:center;height:100vh;margin:0">' +
        `<main style="max-width:420px;text-align:center"><h1 style="font-size:20px">${title}</h1><p style="color:#8b93a3">${message}</p></main></body></html>`,
    );
}

function cookieValue(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return null;
}

function loginCookie(value: string, maxAgeS: number, secure: boolean): string {
  return [`${LOGIN_COOKIE}=${value}`, `Path=${LOGIN_COOKIE_PATH}`, `Max-Age=${maxAgeS}`, 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])].join('; ');
}

function member(res: Response): OverlayMemberIdentity {
  return res.locals.overlayMember;
}

export default function overlayMemberRoute(client: BotClient, avatars: OverlayAvatars, deps: Partial<OverlayMemberRouteDeps> = {}): Router {
  const auth = deps.auth ?? createOverlayAuthService(client);
  const profile = deps.profile ?? cachedPerKey(PROFILE_TTL_MS, PROFILE_CACHE_KEYS, createOverlayProfileSource(client, avatars));
  const limits = deps.limits ?? LIMITS;
  const secureCookie = deps.secureCookie ?? (() => overlayRedirectUri().startsWith('https://'));
  const router = Router();

  const requireOverlayMember = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let identity: OverlayMemberIdentity | null;
    try {
      identity = await auth.authenticate(bearerToken(req));
    } catch {
      res.status(503).json({ error: 'Vérification de session indisponible' });
      return;
    }
    if (!identity) {
      res.status(401).json({ error: 'Session overlay invalide ou expirée' });
      return;
    }
    res.locals.overlayMember = identity;
    next();
  };

  router.get('/api/overlay/auth/start', rateLimited(limits.start), (req: Request, res: Response): void => {
    let start: ReturnType<OverlayAuthService['startLogin']>;
    let secure: boolean;
    try {
      start = auth.startLogin({ port: req.query.port, challenge: req.query.challenge });
      secure = secureCookie();
    } catch {
      page(res, 503, 'Connexion indisponible', 'La connexion depuis l’overlay n’est pas configurée sur le bot.');
      return;
    }
    if (!start.ok) {
      page(res, 400, 'Lien invalide', 'Relance la connexion depuis l’overlay (onglet Plus).');
      return;
    }
    res
      .set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': loginCookie(start.nonce, LOGIN_STATE_TTL_S, secure) })
      .redirect(302, start.authorizeUrl);
  });

  router.get('/api/overlay/auth/callback', rateLimited(limits.callback), async (req: Request, res: Response): Promise<void> => {
    const outcome = await auth
      .completeLogin({ code: req.query.code, state: req.query.state, error: req.query.error, cookieNonce: cookieValue(req, LOGIN_COOKIE) })
      .catch(() => ({ kind: 'invalid' as const }));
    if (outcome.kind === 'invalid') {
      page(res, 400, 'Connexion expirée', 'Ce lien de connexion n’est plus valable. Relance la connexion depuis l’overlay (onglet Plus).');
      return;
    }
    res
      .set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': loginCookie('', 0, secureCookie()) })
      .redirect(302, outcome.url);
  });

  router.post('/api/overlay/auth/redeem', rateLimited(limits.redeem), async (req: Request, res: Response): Promise<void> => {
    const redeemed = await auth.redeem({ ticket: req.body?.ticket, verifier: req.body?.verifier }).catch(() => ({ ok: false as const }));
    if (!redeemed.ok) {
      res.status(400).json({ error: 'Ticket de connexion invalide ou expiré' });
      return;
    }
    const result: OverlayLoginResult = { token: redeemed.token, expiresAt: redeemed.expiresAt, name: redeemed.name };
    res.set('Cache-Control', 'no-store').json(result);
  });

  router.post('/api/overlay/auth/logout', requireOverlayMember, async (_req: Request, res: Response): Promise<void> => {
    try {
      await auth.logout(member(res));
      res.status(204).end();
    } catch {
      res.status(503).json({ error: 'Déconnexion non enregistrée, réessaie' });
    }
  });

  router.get('/api/overlay/me', requireOverlayMember, async (_req: Request, res: Response): Promise<void> => {
    try {
      res.set('Cache-Control', 'no-store').json(await profile(member(res).discordId));
    } catch {
      res.status(503).json({ error: 'Profil overlay indisponible' });
    }
  });

  router.get('/api/admin/overlay/sessions', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const sessions = await auth.listSessions();
    res.json(
      sessions.map(session => ({
        sessionId: session.sessionId,
        discordId: session.discordId,
        name: session.name,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
        expiresAt: session.expiresAt,
      })),
    );
  });

  router.post('/api/admin/overlay/sessions/:sessionId/revoke', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json({ revoked: await auth.revokeSession(String(req.params.sessionId)) });
  });

  return router;
}
