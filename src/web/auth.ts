import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../shared/jwt-secret';
import type { OverlayMemberIdentity, OverlayMemberSessions } from '../features/overlay/overlay-member.types';

export const TOKEN_TTL = '7d';
export const OVERLAY_READ_SCOPE = 'overlay:read';
export const OVERLAY_TOKEN_TTL_DAYS = 180;

export const getSecret = jwtSecret;

export const bearerToken = (req: Request): string | undefined => req.headers.authorization?.replace(/^Bearer /, '');

function verifies(token: string, accepts: (payload: Record<string, unknown>) => boolean): boolean {
  try {
    const payload = jwt.verify(token, getSecret());
    return typeof payload === 'object' && accepts(payload);
  } catch {
    return false;
  }
}

function bearerGuard(accepts: (payload: Record<string, unknown>) => boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = bearerToken(req);
    if (!token) { res.status(401).json({ error: 'Token manquant' }); return; }
    if (!verifies(token, accepts)) { res.status(401).json({ error: 'Token invalide ou expiré' }); return; }
    next();
  };
}

export const requireAdmin = bearerGuard(payload => payload.admin === true);

const isOverlayReader = (payload: Record<string, unknown>) => payload.scope === OVERLAY_READ_SCOPE;

/** `null` : jeton partagé `overlay:read`, sans membre. */
export function overlayViewer(res: Response): OverlayMemberIdentity | null {
  return res.locals.overlayViewer ?? null;
}

/**
 * Données publiques de l'overlay : jeton partagé généré au dashboard, ou session d'un membre
 * connecté avec Discord (révocable, membre toujours sur le serveur).
 */
export function requireOverlayViewer(members: OverlayMemberSessions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = bearerToken(req);
    if (!token) { res.status(401).json({ error: 'Token manquant' }); return; }
    if (verifies(token, isOverlayReader)) {
      res.locals.overlayViewer = null;
      next();
      return;
    }
    let member: OverlayMemberIdentity | null;
    try {
      member = await members.authenticate(token);
    } catch {
      res.status(503).json({ error: 'Vérification de session indisponible' });
      return;
    }
    if (!member) { res.status(401).json({ error: 'Token invalide ou expiré' }); return; }
    res.locals.overlayViewer = member;
    next();
  };
}

export function signOverlayToken(): { token: string; expiresAt: string } {
  const token = jwt.sign({ scope: OVERLAY_READ_SCOPE }, getSecret(), { expiresIn: `${OVERLAY_TOKEN_TTL_DAYS}d` });
  const { exp } = jwt.decode(token) as { exp: number };
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}
