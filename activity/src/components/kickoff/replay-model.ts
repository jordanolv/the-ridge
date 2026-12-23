import type { BallPosition, KickoffEvent, KickoffGameReplay, KickoffKeyframe, KickoffSide, Vec2 } from '../../../../src/features/kickoff/kickoff.types';

export const GAME_SECONDS_PER_SECOND = 2;
const RESPAWN_DELAY = 0.8;

export interface CarState {
  x: number;
  y: number;
  heading: number;
  visible: boolean;
}

export interface FrameState {
  ball: BallPosition;
  cars: Record<KickoffSide, CarState>;
}

export interface PreparedReplay {
  replay: KickoffGameReplay;
  headings: Record<KickoffSide, number>[];
  hidden: Record<KickoffSide, [number, number][]>;
}

const SIDES: KickoffSide[] = ['a', 'b'];

function angleTo(from: Vec2, to: Vec2): number | null {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return Math.hypot(dx, dy) < 0.6 ? null : Math.atan2(dy, dx);
}

function jumpsInto(frame: KickoffKeyframe, side: KickoffSide): boolean {
  return Boolean(frame.cut) || frame.respawn === side;
}

export function prepareReplay(replay: KickoffGameReplay): PreparedReplay {
  const { keyframes } = replay;
  const headings: Record<KickoffSide, number>[] = [];
  let previous: Record<KickoffSide, number> = { a: 0, b: Math.PI };
  keyframes.forEach((frame, index) => {
    const next = keyframes[index + 1];
    const current = { ...previous };
    for (const side of SIDES) {
      if (frame.cut) current[side] = side === 'a' ? 0 : Math.PI;
      if (next && !jumpsInto(next, side)) current[side] = angleTo(frame[side], next[side]) ?? current[side];
    }
    headings.push(current);
    previous = current;
  });

  const hidden: Record<KickoffSide, [number, number][]> = { a: [], b: [] };
  keyframes.forEach((frame, index) => {
    if (frame.respawn && index > 0) hidden[frame.respawn].push([keyframes[index - 1].t, frame.t + RESPAWN_DELAY]);
  });
  return { replay, headings, hidden };
}

function segmentAt(keyframes: KickoffKeyframe[], t: number): number {
  let low = 0;
  let high = keyframes.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (keyframes[mid].t <= t) low = mid;
    else high = mid - 1;
  }
  return low;
}

const smooth = (value: number) => value * value * (3 - 2 * value);
const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

function lerpAngle(from: number, to: number, ratio: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * ratio;
}

export function frameAt(prepared: PreparedReplay, t: number): FrameState {
  const { keyframes } = prepared.replay;
  const index = segmentAt(keyframes, t);
  const from = keyframes[index];
  const to = keyframes[index + 1] ?? from;
  const span = to.t - from.t;
  const ratio = span > 0 ? smooth(Math.min(1, Math.max(0, (t - from.t) / span))) : 0;
  const ballRatio = to.cut ? 0 : ratio;

  const car = (side: KickoffSide): CarState => {
    const moving = !jumpsInto(to, side);
    const position = moving ? [lerp(from[side][0], to[side][0], ratio), lerp(from[side][1], to[side][1], ratio)] : from[side];
    const headingTo = prepared.headings[index + 1]?.[side] ?? prepared.headings[index][side];
    return {
      x: position[0],
      y: position[1],
      heading: moving ? lerpAngle(prepared.headings[index][side], headingTo, ratio) : prepared.headings[index][side],
      visible: !prepared.hidden[side].some(([start, end]) => t >= start && t < end),
    };
  };

  return {
    ball: [lerp(from.ball[0], to.ball[0], ballRatio), lerp(from.ball[1], to.ball[1], ballRatio), lerp(from.ball[2], to.ball[2], ballRatio)],
    cars: { a: car('a'), b: car('b') },
  };
}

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
