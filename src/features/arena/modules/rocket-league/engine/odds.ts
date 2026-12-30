import type { KickoffGoalStyle, KickoffStats } from '../rocket-league.types';

export const REGULATION_SECONDS = 300;
export const FORCED_FINISH_FACTOR = 3;

export interface PlayContext {
  fromKickoff: boolean;
  fromSave: boolean;
  emptyNet: boolean;
}

export const OPEN_PLAY: PlayContext = { fromKickoff: false, fromSave: false, emptyNet: false };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const level = (value: number) => (Math.sqrt(value) - Math.sqrt(6)) * 1.3;

export const kickoffWinChance = (a: KickoffStats, b: KickoffStats) => clamp(0.5 + 0.28 * (level(a.speed) - level(b.speed)), 0.15, 0.85);

export const defenderDemoChance = (defender: KickoffStats, attacker: KickoffStats) =>
  clamp(0.07 + 0.055 * level(defender.demo) - 0.05 * level(attacker.speed), 0.02, 0.24);

export const attackerDemoChance = (attacker: KickoffStats, defender: KickoffStats) =>
  clamp(0.05 + 0.055 * level(attacker.demo) - 0.04 * level(defender.speed), 0.01, 0.22);

export function interceptionChance(defender: KickoffStats, attacker: KickoffStats, context: PlayContext, emptyNet: boolean): number {
  const chance = 0.38 + 0.08 * level(defender.defense) - 0.05 * level(attacker.speed) - (context.fromKickoff ? 0.1 : 0) - (emptyNet ? 0.3 : 0);
  return clamp(chance, 0.06, 0.62);
}

export const overtimePressure = (t: number, regulation = REGULATION_SECONDS) =>
  t >= regulation ? Math.min(0.35, ((t - regulation) / regulation) * 0.5) : 0;

export const aerialShare = (shooter: KickoffStats) => (shooter.aerial / (shooter.aerial + shooter.shooting)) * 0.8;

export const shotQuality = (shooter: KickoffStats, aerial: boolean) => level(aerial ? shooter.aerial : shooter.shooting);

export const onTargetChance = (quality: number, aerial: boolean, pressure: number) => clamp(0.56 + 0.08 * quality - (aerial ? 0.03 : 0) + pressure, 0.3, 0.9);

export function scoreChance(shooter: KickoffStats, keeper: KickoffStats, quality: number, aerial: boolean, context: PlayContext, pressure: number): number {
  const base = context.emptyNet ? 0.86 : 0.3 + 0.1 * quality - 0.09 * level(keeper.defense);
  const bonus = (aerial ? 0.09 : 0) + (context.fromSave ? 0.04 : 0) + (context.fromKickoff ? 0.03 + 0.06 * level(shooter.speed) : 0);
  return clamp(base + bonus + pressure, 0.08, 0.92);
}

export function goalStyle(context: PlayContext, aerial: boolean): KickoffGoalStyle {
  if (context.emptyNet) return 'demo';
  if (context.fromSave) return 'contre';
  if (context.fromKickoff) return 'rush';
  return aerial ? 'aerienne' : 'frappe';
}
