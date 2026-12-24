import { COMBO, SLIP, STAMINA } from './constants';
import type { Level } from './level';

/** 0 au pied de la voie, 1 au sommet : la difficulté monte avec. */
export const heightFraction = (level: Level, y: number) => Math.max(0, Math.min(1, y / level.height));

export const comboWindowSteps = (level: Level, y: number) => Math.round(COMBO.windowSteps + (COMBO.windowStepsAtTop - COMBO.windowSteps) * heightFraction(level, y));

export const slipCost = (level: Level, y: number) => SLIP.cost + SLIP.costAtTop * heightFraction(level, y);

export const drainFactor = (level: Level, y: number) => 1 + STAMINA.drainAtTop * heightFraction(level, y);

export const comboTier = (combo: number) => Math.min(COMBO.maxTier, Math.floor(combo / COMBO.tierSize));

export const comboBonusSteps = (combo: number) => comboTier(combo) * COMBO.bonusSteps;
