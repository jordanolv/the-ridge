import { readFile } from 'node:fs/promises';
import path from 'node:path';

let logo: Promise<Buffer | null> | null = null;

export function shopLogo(): Promise<Buffer | null> {
  logo ??= readFile(path.join(process.cwd(), 'assets', 'profile-card', 'logo.png')).catch(() => null);
  return logo;
}
