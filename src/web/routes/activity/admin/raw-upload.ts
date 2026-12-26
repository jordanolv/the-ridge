import express, { type NextFunction, type Request, type Response } from 'express';

/** Lit le corps brut d'un téléversement : le type est vérifié ensuite dans les octets, jamais dans l'en-tête. */
export function rawUpload(maxBytes: number, tooLarge: string) {
  const raw = express.raw({ type: () => true, limit: maxBytes + 64 * 1024 });
  return (req: Request, res: Response, next: NextFunction): void => {
    raw(req, res, error => {
      if (!error) return next();
      const status = (error as { status?: number }).status === 413 ? 413 : 400;
      res.status(status).json({ error: status === 413 ? tooLarge : 'Fichier illisible' });
    });
  };
}

export const uploadedBody = (body: unknown): Buffer | null => (Buffer.isBuffer(body) ? body : null);
