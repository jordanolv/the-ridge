import type { Request, Response, NextFunction, RequestHandler } from 'express';

export interface WindowLimit {
  limit: number;
  windowMs: number;
}

export function fixedWindow({ limit, windowMs }: WindowLimit, clock: () => number = Date.now): () => number | null {
  let windowStart = 0;
  let count = 0;
  return () => {
    const now = clock();
    if (now - windowStart >= windowMs) {
      windowStart = now;
      count = 0;
    }
    if (count >= limit) return windowStart + windowMs - now;
    count++;
    return null;
  };
}

/** Plafond global par route : derrière le proxy, `req.ip` ne distingue pas les clients. */
export function rateLimited(window: WindowLimit, clock?: () => number): RequestHandler {
  const take = fixedWindow(window, clock);
  return (_req: Request, res: Response, next: NextFunction): void => {
    const waitMs = take();
    if (waitMs === null) {
      next();
      return;
    }
    res.set('Retry-After', String(Math.ceil(waitMs / 1000))).status(429).json({ error: 'Trop de tentatives, réessaie dans un instant' });
  };
}
