import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../shared/jwt-secret';

export const TOKEN_TTL = '7d';

export const getSecret = jwtSecret;

const bearerToken = (req: Request): string | undefined => req.headers.authorization?.replace(/^Bearer /, '');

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
