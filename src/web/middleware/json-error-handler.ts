import type { ErrorRequestHandler } from 'express';

const CLIENT_ERRORS: Record<number, string> = {
  400: 'Requête invalide',
  413: 'Requête trop volumineuse',
  415: 'Format de requête non pris en charge',
};

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown; statusCode?: unknown } | null)?.status ?? (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : 500;
}

/** Remplace la page d'Express, qui renvoie la pile d'appels tant que `NODE_ENV` n'est pas `production`. */
export const jsonErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = statusOf(error);
  if (status >= 500) console.error(`[Web] ${req.method} ${req.path} :`, error);
  res.status(status).set('Cache-Control', 'no-store').json({ error: CLIENT_ERRORS[status] ?? (status >= 500 ? 'Erreur interne' : 'Requête refusée') });
};
