import { isIP } from 'node:net';
import type { Request } from 'express';

const PRIVATE_IPV4 = [/^10\./, /^127\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./];

const unmapped = (address: string) => address.trim().replace(/^::ffff:/i, '');

function isPrivate(address: string): boolean {
  const ip = unmapped(address);
  if (isIP(ip) === 4) return PRIVATE_IPV4.some(range => range.test(ip));
  const lower = ip.toLowerCase();
  return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
}

/**
 * Derrière Traefik, l'adresse du socket est celle du proxy, sur le réseau Docker. On ne lit
 * X-Forwarded-For que dans ce cas, et seulement jusqu'au premier saut public : un appel direct
 * ne peut pas choisir l'adresse qui sera comptée. `trust proxy` n'est pas activé parce qu'il
 * ferait aussi lire X-Forwarded-Host à `req.hostname`, dont dépend le choix de l'Activity.
 */
export function clientAddress(req: Pick<Request, 'headers' | 'socket'>): string {
  const socket = unmapped(req.socket.remoteAddress ?? '');
  if (!isPrivate(socket)) return socket;
  const header = req.headers['x-forwarded-for'];
  const hops = (Array.isArray(header) ? header.join(',') : (header ?? '')).split(',').map(unmapped).filter(hop => isIP(hop));
  for (let index = hops.length - 1; index >= 0; index--) {
    if (!isPrivate(hops[index])) return hops[index];
  }
  return hops[0] ?? socket;
}

interface Window {
  failures: number;
  resetAt: number;
}

export interface LoginThrottleOptions {
  maxFailures: number;
  windowMs: number;
  now?: () => number;
}

export class LoginThrottle {
  private readonly windows = new Map<string, Window>();

  constructor(private readonly options: LoginThrottleOptions) {}

  private now() {
    return this.options.now?.() ?? Date.now();
  }

  /** Secondes à attendre avant un nouvel essai, 0 si l'essai est permis. */
  retryAfter(key: string): number {
    const window = this.windows.get(key);
    if (!window || window.resetAt <= this.now()) return 0;
    return window.failures >= this.options.maxFailures ? Math.ceil((window.resetAt - this.now()) / 1000) : 0;
  }

  fail(key: string): void {
    const now = this.now();
    this.prune(now);
    const window = this.windows.get(key);
    if (!window || window.resetAt <= now) this.windows.set(key, { failures: 1, resetAt: now + this.options.windowMs });
    else window.failures += 1;
  }

  succeed(key: string): void {
    this.windows.delete(key);
  }

  private prune(now: number) {
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
  }
}
