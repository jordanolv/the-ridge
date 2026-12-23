import type { AscensionRejection } from '../ascension.types';

export const MAX_RUN_MS = 30 * 60 * 1000;
export const CLOCK_TOLERANCE_MS = 2_000;

export type RunVerdict = { ok: true; timeMs: number } | { ok: false; reason: AscensionRejection };

/**
 * Le chrono vient du client : il doit rester plausible (au-dessus du minimum physique de la
 * montagne) et ne peut pas dépasser le temps réellement écoulé côté serveur depuis le départ.
 */
export function judgeRunTime(claimedMs: unknown, serverElapsedMs: number, minimumMs: number): RunVerdict {
  if (typeof claimedMs !== 'number' || !Number.isFinite(claimedMs)) return { ok: false, reason: 'invalid-time' };
  const timeMs = Math.round(claimedMs);
  if (timeMs < minimumMs) return { ok: false, reason: 'too-fast' };
  if (timeMs > MAX_RUN_MS) return { ok: false, reason: 'too-slow' };
  if (timeMs > serverElapsedMs + CLOCK_TOLERANCE_MS) return { ok: false, reason: 'clock-mismatch' };
  return { ok: true, timeMs };
}
