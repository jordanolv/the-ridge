import { WIND } from './constants';
import type { Level } from './level';
import { createRng } from './rng';

export interface WindState {
  /** Sens de la rafale en cours, 0 sans vent. */
  gust: -1 | 0 | 1;
  /** Sens de la rafale annoncée, 0 sans annonce. */
  warning: -1 | 0 | 1;
}

const CALM: WindState = { gust: 0, warning: 0 };

/** Les rafales ne dépendent que de la graine et du pas : pas d'état à rejouer. */
export function windAt(level: Level, step: number): WindState {
  const period = Math.floor(step / WIND.periodSteps);
  const rng = createRng(level.seed ^ Math.imul(period + 1, 0x9e3779b1));
  if (rng() >= 0.65) return CALM;
  const dir = rng() < 0.5 ? -1 : 1;
  const warnAt = Math.floor(rng() * (WIND.periodSteps - WIND.gustSteps - WIND.warningSteps));
  const offset = step - period * WIND.periodSteps;
  if (offset < warnAt) return CALM;
  if (offset < warnAt + WIND.warningSteps) return { gust: 0, warning: dir };
  if (offset < warnAt + WIND.warningSteps + WIND.gustSteps) return { gust: dir, warning: 0 };
  return CALM;
}

export const isWindy = (level: Level, y: number) => y >= level.windFrom;
