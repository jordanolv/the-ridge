import type { Request, Response } from 'express';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const gzipped = promisify(gzip);

export async function sendCompressedJson(req: Request, res: Response, body: unknown): Promise<void> {
  res.vary('Accept-Encoding');
  if (!req.acceptsEncodings('gzip')) {
    res.json(body);
    return;
  }
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' });
  res.send(await gzipped(JSON.stringify(body)));
}
