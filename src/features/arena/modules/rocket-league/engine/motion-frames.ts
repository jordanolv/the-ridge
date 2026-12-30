import type { BallPosition, KickoffCarAction, KickoffKeyframe, KickoffSide } from '../rocket-league.types';

export const MOTION_SIDES: readonly KickoffSide[] = ['a', 'b'];

export interface CarPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  visible: boolean;
  boosting: boolean;
  action: KickoffCarAction | null;
}

export interface TouchMark {
  t: number;
  side: KickoffSide;
  at: BallPosition;
}

export interface Interpolation {
  keyframes: KickoffKeyframe[];
  touches: TouchMark[];
  ball(t: number): BallPosition;
  car(side: KickoffSide, t: number): CarPose;
}

export const other = (side: KickoffSide): KickoffSide => (side === 'a' ? 'b' : 'a');
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;
export const smooth = (value: number) => value * value * (3 - 2 * value);

export function lerpAngle(from: number, to: number, ratio: number): number {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * ratio;
}

export function frameIndexAt(keyframes: readonly KickoffKeyframe[], t: number): number {
  let low = 0;
  let high = keyframes.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (keyframes[mid].t <= t) low = mid;
    else high = mid - 1;
  }
  return low;
}
