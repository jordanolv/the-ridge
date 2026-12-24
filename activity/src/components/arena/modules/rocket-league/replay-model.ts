import { motionAt, prepareMotion, type CarPose, type MotionFrame, type PreparedMotion } from '../../../../../../src/features/arena/modules/rocket-league/engine/motion';
import type { KickoffEvent, KickoffGameReplay } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';

export const GAME_SECONDS_PER_SECOND = 2;
export type CarState = CarPose;
export type FrameState = MotionFrame;
export type PreparedReplay = PreparedMotion;
export const prepareReplay = prepareMotion;
export const frameAt = motionAt;

export function eventsUntil(events: readonly KickoffEvent[], t: number): KickoffEvent[] {
  return events.filter(event => event.t <= t);
}

export function scoreAt(events: readonly KickoffEvent[], t: number): [number, number] {
  let score: [number, number] = [0, 0];
  for (const event of events) if (event.kind === 'goal' && event.t <= t && event.score) score = event.score;
  return score;
}

export function clockLabel(t: number, replay: Pick<KickoffGameReplay, 'regulation' | 'overtime'>): string {
  const format = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  if (t <= replay.regulation || !replay.overtime) return format(Math.max(0, Math.ceil(replay.regulation - t)));
  return `+${format(t - replay.regulation)}`;
}
