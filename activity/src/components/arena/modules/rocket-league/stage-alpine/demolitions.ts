import type { CarPose, MotionEffect } from '../../../../../../../src/features/arena/modules/rocket-league/engine/motion';
import type { BallPosition, KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';

export interface Demolition {
  t: number;
  victim: KickoffSide;
  at: BallPosition;
  respawn: { t: number; at: BallPosition } | null;
}

export const RESPAWN_SEARCH = { step: 1 / 30, horizon: 8 } as const;

export type PoseAt = (side: KickoffSide, t: number) => Pick<CarPose, 'x' | 'y' | 'z' | 'visible'>;

export function demolitions(effects: readonly MotionEffect[], duration: number, poseAt: PoseAt): Demolition[] {
  return effects
    .filter(effect => effect.kind === 'demo')
    .map(effect => {
      const victim: KickoffSide = effect.side === 'a' ? 'b' : 'a';
      const end = Math.min(duration, effect.t + RESPAWN_SEARCH.horizon);
      let hidden = false;
      for (let step = 0; effect.t + step * RESPAWN_SEARCH.step <= end; step++) {
        const t = effect.t + step * RESPAWN_SEARCH.step;
        const pose = poseAt(victim, t);
        if (!pose.visible) hidden = true;
        else if (hidden) return { t: effect.t, victim, at: effect.at, respawn: { t, at: [pose.x, pose.y, pose.z] as BallPosition } };
      }
      return { t: effect.t, victim, at: effect.at, respawn: null };
    });
}

export interface ActiveRespawn {
  victim: KickoffSide;
  at: BallPosition;
  age: number;
}

export function activeRespawns(list: readonly Demolition[], t: number, lifetime: number): ActiveRespawn[] {
  const active: ActiveRespawn[] = [];
  for (const { respawn, victim } of list) {
    if (respawn && t >= respawn.t && t < respawn.t + lifetime) active.push({ victim, at: respawn.at, age: t - respawn.t });
  }
  return active;
}
