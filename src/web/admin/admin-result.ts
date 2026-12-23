import type { Response } from 'express';
import type { AdminResult } from './admin-parity.types';

export function sendAdminResult<T>(res: Response, result: AdminResult<T>): void {
  if (result.ok === true) res.json(result.data);
  else res.status(result.status).json({ error: result.error });
}
