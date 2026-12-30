import { legacyInterpolation } from './motion-legacy';
import { physicsInterpolation } from './motion-physics';
import { clamp, lerp, other, type CarPose, type Interpolation } from './motion-frames';
import { PHYSICS_ENGINE_VERSION } from './physics/constants';
import type { BallPosition, KickoffGameReplay, KickoffKeyframe, KickoffSide } from '../rocket-league.types';

export { MOTION_SIDES, type CarPose } from './motion-frames';
export const BALL_RADIUS = 1.5;

const GOAL_SLOW = { before: 1.1, after: 0.9, ramp: 0.3, rate: 0.35 } as const;
const BALL_VANISH = 0.12;

export interface MotionFrame {
  ball: BallPosition;
  ballVisible: boolean;
  cars: Record<KickoffSide, CarPose>;
}

export type MotionEffectKind = 'goal' | 'demo' | 'save' | 'touch';

export interface MotionEffect {
  kind: MotionEffectKind;
  t: number;
  side: KickoffSide;
  at: BallPosition;
}

export interface PreparedMotion {
  replay: KickoffGameReplay;
  keyframes: KickoffKeyframe[];
  interpolation: Interpolation;
  ballHidden: [number, number][];
  effects: MotionEffect[];
  goals: number[];
}

export const isPhysicsReplay = (replay: Pick<KickoffGameReplay, 'engine'>) => (replay.engine ?? 0) >= PHYSICS_ENGINE_VERSION;

export function prepareMotion(replay: KickoffGameReplay): PreparedMotion {
  const interpolation = isPhysicsReplay(replay) ? physicsInterpolation(replay) : legacyInterpolation(replay);
  const goals = replay.events.filter(event => event.kind === 'goal').map(event => event.t);
  const ballHidden: [number, number][] = goals.map(goal => {
    const reset = interpolation.keyframes.find(frame => frame.cut && frame.t > goal);
    return [goal + BALL_VANISH, reset ? reset.t : replay.duration + 1];
  });
  const prepared: PreparedMotion = { replay, keyframes: interpolation.keyframes, interpolation, ballHidden, effects: [], goals };
  prepared.effects = collectEffects(prepared);
  return prepared;
}

function collectEffects({ replay, interpolation }: PreparedMotion): MotionEffect[] {
  const effects: MotionEffect[] = interpolation.touches.map(touch => ({ kind: 'touch', ...touch }));
  for (const event of replay.events) {
    if (!event.side) continue;
    if (event.kind === 'goal' || event.kind === 'save') effects.push({ kind: event.kind, t: event.t, side: event.side, at: interpolation.ball(event.t) });
    if (event.kind === 'demo') {
      const victim = interpolation.car(other(event.side), Math.max(0, event.t - 0.05));
      effects.push({ kind: 'demo', t: event.t, side: event.side, at: [victim.x, victim.y, victim.z] });
    }
  }
  return effects.sort((x, y) => x.t - y.t);
}

export function motionAt(prepared: PreparedMotion, t: number): MotionFrame {
  const { interpolation } = prepared;
  return {
    ball: interpolation.ball(t),
    ballVisible: !prepared.ballHidden.some(([start, end]) => t >= start && t < end),
    cars: { a: interpolation.car('a', t), b: interpolation.car('b', t) },
  };
}

export function playbackRate(prepared: PreparedMotion, t: number): number {
  let weight = 0;
  for (const goal of prepared.goals) {
    const start = goal - GOAL_SLOW.before;
    const end = goal + GOAL_SLOW.after;
    if (t < start - GOAL_SLOW.ramp || t > end + GOAL_SLOW.ramp) continue;
    const rising = clamp((t - (start - GOAL_SLOW.ramp)) / GOAL_SLOW.ramp, 0, 1);
    const falling = clamp((end + GOAL_SLOW.ramp - t) / GOAL_SLOW.ramp, 0, 1);
    weight = Math.max(weight, Math.min(rising, falling));
  }
  return lerp(1, GOAL_SLOW.rate, weight);
}

export function activeEffects(prepared: PreparedMotion, t: number, lifetime: Record<MotionEffectKind, number>): { effect: MotionEffect; age: number }[] {
  return prepared.effects.filter(effect => t >= effect.t && t < effect.t + lifetime[effect.kind]).map(effect => ({ effect, age: t - effect.t }));
}
