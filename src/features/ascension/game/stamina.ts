import { STAMINA } from './constants';

export interface Stamina {
  value: number;
  exhausted: boolean;
}

export type GripEffort = 'hold' | 'climb' | 'rest' | 'none';

export const freshStamina = (): Stamina => ({ value: STAMINA.max, exhausted: false });

export const canGrip = (stamina: Stamina) => !stamina.exhausted && stamina.value > 0;

export function stepStamina(stamina: Stamina, effort: GripEffort, seconds: number, windy = false): Stamina {
  if (effort === 'rest') {
    const value = Math.min(STAMINA.max, stamina.value + STAMINA.regenPerSecond * seconds);
    return { value, exhausted: stamina.exhausted && value < STAMINA.recoverThreshold };
  }
  if (effort === 'none') return stamina;

  const rate = effort === 'climb' ? STAMINA.climbDrainPerSecond : STAMINA.holdDrainPerSecond;
  return drain(stamina, rate * (windy ? STAMINA.windDrainMultiplier : 1) * seconds);
}

export function drain(stamina: Stamina, amount: number): Stamina {
  const value = Math.max(0, stamina.value - amount);
  return { value, exhausted: stamina.exhausted || value === 0 };
}
