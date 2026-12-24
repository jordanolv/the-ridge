import { STEPS_PER_SECOND } from './constants';
import type { PlayerInput } from './climber';
import { HOLD_KEYS } from './keys';

export const MAX_RUN_STEPS = 30 * 60 * STEPS_PER_SECOND;
export const MAX_LOG_RUNS = 24_000;

const RUN = /^[0-9a-v][0-9a-z]{1,4}$/;

/** `mask` : 0 sans touche, sinon le rang de la touche dans `HOLD_KEYS` plus un. */
export interface InputRun {
  mask: number;
  steps: number;
}

export const maskOf = (input: PlayerInput) => (input.press === null ? 0 : HOLD_KEYS.indexOf(input.press) + 1);

export const inputOf = (mask: number): PlayerInput => ({ press: mask === 0 ? null : HOLD_KEYS[mask - 1] });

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

/**
 * Une frappe ne dure qu'un pas : l'Activity n'enregistre jamais deux fois de suite la même touche.
 * Une plage plus longue viendrait d'un journal forgé, qui rejouerait la touche à chaque pas.
 */
export function decodeInputLog(encoded: unknown): InputRun[] | null {
  if (typeof encoded !== 'string' || encoded.length === 0) return null;
  const parts = encoded.split(',');
  if (parts.length > MAX_LOG_RUNS) return null;

  const runs: InputRun[] = [];
  let total = 0;
  for (const part of parts) {
    if (!RUN.test(part)) return null;
    const mask = parseInt(part[0], 32);
    const steps = parseInt(part.slice(1), 36);
    total += steps;
    if (steps < 1 || total > MAX_RUN_STEPS || mask > HOLD_KEYS.length || (mask !== 0 && steps !== 1)) return null;
    runs.push({ mask, steps });
  }
  return runs;
}
