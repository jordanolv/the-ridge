import { FIELD } from './match-engine';
import type { BallPosition, KickoffCarAction, KickoffGameReplay, KickoffKeyframe, KickoffSide, Vec2 } from '../kickoff.types';

export const MOTION_SIDES: readonly KickoffSide[] = ['a', 'b'];
export const BALL_RADIUS = 1.5;

const RESPAWN_DELAY = 0.8;
const CAR_LIMIT = [FIELD.halfLength - 1.5, FIELD.halfWidth - 1.5] as const;
const JUMP_WINDOW = 0.9;
const FLIP_WINDOW = 0.6;
const JUMP_HEIGHT = 1.6;
const FLIP_HEIGHT = 1;
const AERIAL_PITCH = 0.9;
const BOOST_SPEED = 24;
const GOAL_SLOW = { before: 1.1, after: 0.9, ramp: 0.3, rate: 0.35 } as const;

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
  headings: Record<KickoffSide, number>[];
  heights: Record<KickoffSide, number>[];
  hidden: Record<KickoffSide, [number, number][]>;
  ballHidden: [number, number][];
  effects: MotionEffect[];
  goals: number[];
}

const other = (side: KickoffSide): KickoffSide => (side === 'a' ? 'b' : 'a');
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;
const smooth = (value: number) => value * value * (3 - 2 * value);
const distance = (from: readonly number[], to: readonly number[]) => Math.hypot(to[0] - from[0], to[1] - from[1]);

function lerpAngle(from: number, to: number, ratio: number): number {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * ratio;
}

function angleTo(from: Vec2, to: Vec2): number | null {
  return distance(from, to) < 0.6 ? null : Math.atan2(to[1] - from[1], to[0] - from[0]);
}

function jumpsInto(frame: KickoffKeyframe | undefined, side: KickoffSide): boolean {
  return Boolean(frame?.cut) || frame?.respawn === side;
}

function variation(index: number): number {
  const hashed = Math.imul(index + 1, 2654435761) >>> 0;
  return (hashed % 1000) / 1000;
}

function inferHints(keyframes: readonly KickoffKeyframe[]): KickoffKeyframe[] {
  return keyframes.map((frame, index) => {
    const previous = keyframes[index - 1];
    if (!previous || frame.cut) return frame;
    const span = Math.max(0.1, frame.t - previous.t);
    const act: Partial<Record<KickoffSide, KickoffCarAction>> = {};
    for (const side of MOTION_SIDES) {
      if (!jumpsInto(frame, side) && distance(previous[side], frame[side]) / span > BOOST_SPEED * 0.75) act[side] = 'boost';
    }
    const moved = distance(previous.ball, frame.ball) > 4;
    const nearest = MOTION_SIDES.map(side => ({ side, gap: distance(previous[side], previous.ball) })).sort((x, y) => x.gap - y.gap)[0];
    const touch = moved && nearest.gap < 9 ? nearest.side : undefined;
    if (touch) act[touch] = frame.ball[2] > 6 ? 'aerial' : frame.ball[2] > 1.5 ? 'jump' : (act[touch] ?? 'flip');
    return { ...frame, ...(touch ? { touch } : {}), ...(Object.keys(act).length ? { act } : {}) };
  });
}

function withHints(replay: KickoffGameReplay): KickoffKeyframe[] {
  const hinted = replay.keyframes.some(frame => frame.act || frame.touch);
  return hinted ? replay.keyframes : inferHints(replay.keyframes);
}

export function prepareMotion(replay: KickoffGameReplay): PreparedMotion {
  const keyframes = withHints(replay);

  const headings: Record<KickoffSide, number>[] = [];
  let previous: Record<KickoffSide, number> = { a: 0, b: Math.PI };
  keyframes.forEach((frame, index) => {
    const next = keyframes[index + 1];
    const current = { ...previous };
    for (const side of MOTION_SIDES) {
      if (frame.cut) current[side] = side === 'a' ? 0 : Math.PI;
      if (next && !jumpsInto(next, side)) current[side] = angleTo(frame[side], next[side]) ?? current[side];
    }
    headings.push(current);
    previous = current;
  });

  const heights = keyframes.map(frame => {
    const height = (side: KickoffSide) => (frame.act?.[side] === 'aerial' && frame.touch !== side ? Math.max(0, frame.ball[2] - 1) : 0);
    return { a: height('a'), b: height('b') };
  });

  const hidden: Record<KickoffSide, [number, number][]> = { a: [], b: [] };
  keyframes.forEach((frame, index) => {
    if (frame.respawn && index > 0) hidden[frame.respawn].push([keyframes[index - 1].t, frame.t + RESPAWN_DELAY]);
  });

  const goals = replay.events.filter(event => event.kind === 'goal').map(event => event.t);
  const ballHidden: [number, number][] = goals.map(goal => {
    const reset = keyframes.find(frame => frame.cut && frame.t > goal);
    return [goal + 0.12, reset ? reset.t : replay.duration + 1];
  });

  const prepared: PreparedMotion = { replay, keyframes, headings, heights, hidden, ballHidden, effects: [], goals };
  prepared.effects = collectEffects(prepared);
  return prepared;
}

function collectEffects(prepared: PreparedMotion): MotionEffect[] {
  const effects: MotionEffect[] = [];
  const { keyframes, replay } = prepared;
  keyframes.forEach((frame, index) => {
    if (!frame.touch || index === 0) return;
    const start = keyframes[index - 1];
    effects.push({ kind: 'touch', t: start.t, side: frame.touch, at: start.ball });
  });
  for (const event of replay.events) {
    if (!event.side) continue;
    if (event.kind === 'goal') effects.push({ kind: 'goal', t: event.t, side: event.side, at: ballAt(prepared, event.t) });
    if (event.kind === 'save') effects.push({ kind: 'save', t: event.t, side: event.side, at: ballAt(prepared, event.t) });
    if (event.kind === 'demo') {
      const victim = carAt(prepared, other(event.side), Math.max(0, event.t - 0.05));
      effects.push({ kind: 'demo', t: event.t, side: event.side, at: [victim.x, victim.y, victim.z] });
    }
  }
  return effects.sort((x, y) => x.t - y.t);
}

function segmentAt(keyframes: readonly KickoffKeyframe[], t: number): number {
  let low = 0;
  let high = keyframes.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (keyframes[mid].t <= t) low = mid;
    else high = mid - 1;
  }
  return low;
}

interface Segment {
  index: number;
  from: KickoffKeyframe;
  to: KickoffKeyframe;
  span: number;
  elapsed: number;
  ratio: number;
}

function segment(prepared: PreparedMotion, t: number): Segment {
  const { keyframes } = prepared;
  const index = segmentAt(keyframes, t);
  const from = keyframes[index];
  const to = keyframes[index + 1] ?? from;
  const span = to.t - from.t;
  const elapsed = clamp(t - from.t, 0, Math.max(0, span));
  return { index, from, to, span, elapsed, ratio: span > 0 ? elapsed / span : 0 };
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): [number, number] {
  const a = 2 * p1;
  const b = p2 - p0;
  const c = 2 * p0 - 5 * p1 + 4 * p2 - p3;
  const d = -p0 + 3 * p1 - 3 * p2 + p3;
  return [0.5 * (a + b * u + c * u * u + d * u * u * u), 0.5 * (b + 2 * c * u + 3 * d * u * u)];
}

function ballAt(prepared: PreparedMotion, t: number): BallPosition {
  const { from, to, ratio, index } = segment(prepared, t);
  if (to.cut || to === from) return [from.ball[0], from.ball[1], from.ball[2]];
  const struck = Boolean(to.touch);
  const along = struck ? 1 - (1 - ratio) * (1 - ratio) : smooth(ratio);
  const travel = distance(from.ball, to.ball);
  const lifted = struck && (from.ball[2] > 0 || to.ball[2] > 0 || travel > 25);
  const arc = lifted ? Math.min(9, travel * 0.12) * (0.4 + 0.6 * variation(index)) : 0;
  return [lerp(from.ball[0], to.ball[0], along), lerp(from.ball[1], to.ball[1], along), lerp(from.ball[2], to.ball[2], along) + arc * 4 * along * (1 - along)];
}

function actionWindow(side: KickoffSide, to: KickoffKeyframe, span: number, elapsed: number, length: number): number | null {
  const start = to.touch === side ? 0 : Math.max(0, span - length);
  const progress = (elapsed - start) / length;
  return progress >= 0 && progress <= 1 ? progress : null;
}

function carAt(prepared: PreparedMotion, side: KickoffSide, t: number): CarPose {
  const { keyframes, headings, heights } = prepared;
  const { index, from, to, span, elapsed, ratio } = segment(prepared, t);
  const moving = to !== from && !jumpsInto(to, side);

  let x = from[side][0];
  let y = from[side][1];
  let speed = 0;
  let velocityHeading: number | null = null;
  if (moving) {
    const before = jumpsInto(from, side) ? from : (keyframes[index - 1] ?? from);
    const after = jumpsInto(keyframes[index + 2], side) ? to : (keyframes[index + 2] ?? to);
    const [px, vx] = catmullRom(before[side][0], from[side][0], to[side][0], after[side][0], ratio);
    const [py, vy] = catmullRom(before[side][1], from[side][1], to[side][1], after[side][1], ratio);
    x = clamp(px, -CAR_LIMIT[0], CAR_LIMIT[0]);
    y = clamp(py, -CAR_LIMIT[1], CAR_LIMIT[1]);
    speed = span > 0 ? Math.hypot(vx, vy) / span : 0;
    if (speed > 1) velocityHeading = Math.atan2(vy, vx);
  }

  const nextHeading = headings[index + 1]?.[side] ?? headings[index][side];
  const baseHeading = moving ? lerpAngle(headings[index][side], nextHeading, smooth(ratio)) : headings[index][side];
  const heading = velocityHeading === null ? baseHeading : lerpAngle(baseHeading, velocityHeading, clamp((speed - 1) / 4, 0, 1));

  const z0 = heights[index][side];
  const z1 = moving ? heights[index + 1][side] : z0;
  let z = z1 >= z0 ? lerp(z0, z1, smooth(ratio)) : lerp(z0, z1, ratio * ratio);
  let pitch = 0;
  const action = moving ? (to.act?.[side] ?? null) : null;

  if (action === 'jump') {
    const progress = actionWindow(side, to, span, elapsed, JUMP_WINDOW);
    if (progress !== null) {
      z += JUMP_HEIGHT * 4 * progress * (1 - progress);
      pitch = 0.25 * Math.sin(Math.PI * progress);
    }
  } else if (action === 'flip') {
    const progress = actionWindow(side, to, span, elapsed, FLIP_WINDOW);
    if (progress !== null) {
      z += FLIP_HEIGHT * 4 * progress * (1 - progress);
      pitch = -2 * Math.PI * smooth(progress);
    }
  } else if (action === 'aerial') {
    if (z1 > z0) pitch = AERIAL_PITCH * Math.sin(Math.PI * Math.min(1, ratio * 1.2));
    else if (z0 > z1) pitch = AERIAL_PITCH * (1 - ratio) * (1 - ratio);
    else {
      const progress = actionWindow(side, to, span, elapsed, 1.2);
      if (progress !== null) {
        z += 3 * 4 * progress * (1 - progress);
        pitch = 0.6 * Math.sin(Math.PI * progress);
      }
    }
  }

  const boosting = action === 'boost' || action === 'demo' || (action === 'aerial' && z1 > z0) || speed > BOOST_SPEED;
  return {
    x,
    y,
    z: Math.max(0, z),
    heading,
    pitch,
    visible: !prepared.hidden[side].some(([start, end]) => t >= start && t < end),
    boosting,
    action,
  };
}

export function motionAt(prepared: PreparedMotion, t: number): MotionFrame {
  return {
    ball: ballAt(prepared, t),
    ballVisible: !prepared.ballHidden.some(([start, end]) => t >= start && t < end),
    cars: { a: carAt(prepared, 'a', t), b: carAt(prepared, 'b', t) },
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
