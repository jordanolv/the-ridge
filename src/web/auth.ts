import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export const TOKEN_TTL = '7d';
export const OVERLAY_READ_SCOPE = 'overlay:read';
export const OVERLAY_TOKEN_TTL_DAYS = 180;

export function getSecret(): string {
  const s = process.env.WEB_JWT_SECRET;
  if (!s) throw new Error('WEB_JWT_SECRET manquant');
  return s;
}

function bearerGuard(accepts: (payload: Record<string, unknown>) => boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) { res.status(401).json({ error: 'Token manquant' }); return; }
    let accepted: boolean;
    try {
      const payload = jwt.verify(token, getSecret());
      accepted = typeof payload === 'object' && accepts(payload);
    } catch {
      accepted = false;
    }
    if (!accepted) { res.status(401).json({ error: 'Token invalide ou expiré' }); return; }
    next();
  };
}

export const requireAdmin = bearerGuard(payload => payload.admin === true);

export const requireOverlayReader = bearerGuard(payload => payload.scope === OVERLAY_READ_SCOPE);

export function signOverlayToken(): { token: string; expiresAt: string } {
  const token = jwt.sign({ scope: OVERLAY_READ_SCOPE }, getSecret(), { expiresIn: `${OVERLAY_TOKEN_TTL_DAYS}d` });
  const { exp } = jwt.decode(token) as { exp: number };
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}
