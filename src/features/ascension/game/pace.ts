import { COMBO, SLIP } from './constants';
import type { Level } from './level';

/** 0 au pied de la voie, 1 au sommet : la difficulté monte avec. */
export const heightFraction = (level: Level, y: number) => Math.max(0, Math.min(1, y / level.height));

export const comboWindowSteps = (level: Level, y: number) => Math.round(COMBO.windowSteps + (COMBO.windowStepsAtTop - COMBO.windowSteps) * heightFraction(level, y));

export const slipPenaltySteps = (level: Level, y: number, gusting: boolean) =>
  SLIP.penaltySteps + Math.round(SLIP.penaltyStepsAtTop * heightFraction(level, y)) + (gusting ? SLIP.gustPenaltySteps : 0);

export const comboTier = (combo: number) => Math.min(COMBO.maxTier, Math.floor(combo / COMBO.tierSize));

export const comboBonusSteps = (combo: number) => comboTier(combo) * COMBO.bonusSteps;
