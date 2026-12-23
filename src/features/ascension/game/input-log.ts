import { STEPS_PER_SECOND } from './constants';
import type { PlayerInput } from './climber';

const KEYS = ['left', 'right', 'up', 'down', 'jump'] as const;

export const MAX_RUN_STEPS = 30 * 60 * STEPS_PER_SECOND;
export const MAX_LOG_RUNS = 24_000;

const RUN = /^[0-9a-v][0-9a-z]{1,4}$/;

export interface InputRun {
  mask: number;
  steps: number;
}

export const maskOf = (input: PlayerInput) => KEYS.reduce((mask, key, bit) => (input[key] ? mask | (1 << bit) : mask), 0);

export function inputOf(mask: number): PlayerInput {
  return { left: (mask & 1) !== 0, right: (mask & 2) !== 0, up: (mask & 4) !== 0, down: (mask & 8) !== 0, jump: (mask & 16) !== 0 };
}

/** Journal des entrées d'une course, une entrée par pas de simulation, compressé par plages identiques. */
export class InputRecorder {
  private runs: InputRun[] = [];

  record(input: PlayerInput): void {
    const mask = maskOf(input);
    const last = this.runs.at(-1);
    if (last && last.mask === mask) last.steps++;
    else this.runs.push({ mask, steps: 1 });
  }

  clear(): void {
    this.runs = [];
  }

  encode(): string {
    return encodeInputLog(this.runs);
  }
}

export const encodeInputLog = (runs: InputRun[]) => runs.map(run => `${run.mask.toString(32)}${run.steps.toString(36)}`).join(',');

export function decodeInputLog(encoded: unknown): InputRun[] | null {
  if (typeof encoded !== 'string' || encoded.length === 0) return null;
  const parts = encoded.split(',');
  if (parts.length > MAX_LOG_RUNS) return null;

  const runs: InputRun[] = [];
  let total = 0;
  for (const part of parts) {
    if (!RUN.test(part)) return null;
    const steps = parseInt(part.slice(1), 36);
    total += steps;
    if (steps < 1 || total > MAX_RUN_STEPS) return null;
    runs.push({ mask: parseInt(part[0], 32), steps });
  }
  return runs;
}
