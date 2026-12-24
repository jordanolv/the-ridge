import type { AscensionRejection } from '../ascension.types';
import { decodeInputLog } from '../game/input-log';
import type { Level } from '../game/level';
import { replayRun } from '../game/replay';
import { stepsToMs } from '../game/run-time';

export const CLOCK_TOLERANCE_MS = 2_000;

export type RunVerdict = { ok: true; timeMs: number; steps: number; bonusSteps: number; penaltySteps: number } | { ok: false; reason: AscensionRejection };

/**
 * Le client n'envoie que ses entrées, arrêtées au pas où il touche le sommet : le temps est celui
 * de la course rejouée ici. Le journal ne peut pas durer plus que le temps réellement écoulé depuis
 * le départ, vérifié avant le rejeu pour que son coût reste borné par l'attente. Le bonus des combos
 * et la pénalité des glissades sortent eux aussi du rejeu : le client ne peut pas les annoncer.
 */
export function judgeRun(encodedInputs: unknown, level: Level, serverElapsedMs: number): RunVerdict {
  const runs = decodeInputLog(encodedInputs);
  if (!runs) return { ok: false, reason: 'invalid-run' };
  const steps = runs.reduce((sum, run) => sum + run.steps, 0);
  if (stepsToMs(steps) > serverElapsedMs + CLOCK_TOLERANCE_MS) return { ok: false, reason: 'clock-mismatch' };
  const replay = replayRun(level, runs);
  if (!replay.reachedSummit || replay.steps !== steps) return { ok: false, reason: 'summit-not-reached' };
  const { bonusSteps, penaltySteps } = replay;
  return { ok: true, timeMs: stepsToMs(steps - bonusSteps + penaltySteps), steps, bonusSteps, penaltySteps };
}
