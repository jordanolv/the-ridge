import type { KickoffSide } from '../../rocket-league.types';
import { ballAt, segmentIndexAt, type BallPath } from './ball';
import { centerOf, stateAt, velocity3, type Car, type HopKind } from './car';
import { ARENA, BALL, CONTACT_DISTANCE, DEMO_DISTANCE, SAMPLE, SCAN_STEP } from './constants';
import { norm3 } from './vector';

export const SIDES: readonly KickoffSide[] = ['a', 'b'];

export interface Scene {
  cars: Record<KickoffSide, Car>;
  ball: BallPath;
  lastTouch?: { side: KickoffSide; t: number };
}

export type LegEvent =
  | { kind: 'touch'; side: KickoffSide; t: number }
  | { kind: 'ram'; t: number }
  | { kind: 'goal'; t: number }
  | { kind: 'respawn'; side: KickoffSide; t: number }
  | { kind: 'end'; t: number };

export interface LegOptions {
  until: number;
  ram?: { hunter: KickoffSide; victim: KickoffSide };
  scoring?: boolean;
  ghost?: boolean;
}

export interface Mark {
  t: number;
  takeoff?: Partial<Record<KickoffSide, HopKind>>;
}

const REFINE = 12;
const SETTLE = 1e-4;
const REARM = 0.12;
const MAX_STEP = 0.5;
const SPEED_MARGIN = 6;

export const visible = (car: Car, t: number) => car.hiddenUntil === null || t >= car.hiddenUntil;

function bouncedBetween(path: BallPath, from: number, to: number): boolean {
  return path.segments.some(segment => segment.end === 'bounce' && segment.t1 >= from && segment.t1 <= to);
}

function touching(scene: Scene, side: KickoffSide, t: number): boolean {
  const car = scene.cars[side];
  if (!visible(car, t)) return false;
  if (scene.lastTouch && scene.lastTouch.side === side && t < scene.lastTouch.t + REARM && !bouncedBetween(scene.ball, scene.lastTouch.t, t)) return false;
  const ball = ballAt(scene.ball, t);
  if (Math.abs(ball.p[0]) > ARENA.halfLength + BALL.radius) return false;
  const state = stateAt(car, t);
  const center = centerOf(state);
  const normal = [ball.p[0] - center[0], ball.p[1] - center[1], ball.p[2] - center[2]];
  if (norm3(normal[0], normal[1], normal[2]) > CONTACT_DISTANCE) return false;
  const velocity = velocity3(state);
  return normal[0] * (ball.v[0] - velocity[0]) + normal[1] * (ball.v[1] - velocity[1]) + normal[2] * (ball.v[2] - velocity[2]) < 0;
}

function rammed(scene: Scene, ram: NonNullable<LegOptions['ram']>, t: number): boolean {
  const hunter = scene.cars[ram.hunter];
  const victim = scene.cars[ram.victim];
  if (!visible(hunter, t) || !visible(victim, t)) return false;
  const a = centerOf(stateAt(hunter, t));
  const b = centerOf(stateAt(victim, t));
  return norm3(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= DEMO_DISTANCE;
}

function refine(from: number, to: number, hit: (t: number) => boolean): number {
  let low = from;
  let high = to;
  for (let step = 0; step < REFINE; step++) {
    const middle = (low + high) / 2;
    if (hit(middle)) high = middle;
    else low = middle;
  }
  return high;
}

export function nextEvent(scene: Scene, t0: number, options: LegOptions): LegEvent {
  const goal = !options.scoring && scene.ball.goal && scene.ball.goal.t > t0 ? scene.ball.goal.t : Infinity;
  const respawns = SIDES.flatMap(side => {
    const at = scene.cars[side].hiddenUntil;
    return at !== null && at > t0 && at <= options.until ? [{ side, at }] : [];
  });
  const checks: { hit: (time: number) => boolean; event: (time: number) => LegEvent }[] = [];
  if (!options.ghost) for (const side of SIDES) checks.push({ hit: time => touching(scene, side, time), event: time => ({ kind: 'touch', side, t: time }) });
  if (options.ram) {
    const ram = options.ram;
    checks.push({ hit: time => rammed(scene, ram, time), event: time => ({ kind: 'ram', t: time }) });
  }
  const start = t0 + SETTLE;
  let previous = start;
  for (let t = start; previous < options.until; t = Math.min(options.until, t + safeStep(scene, t, options))) {
    let first: LegEvent | null = null;
    for (const check of checks) {
      if (!check.hit(t)) continue;
      const when = t === start ? t : refine(previous, t, check.hit);
      if (!first || when < first.t) first = check.event(when);
    }
    const respawn = respawns.find(entry => entry.at <= t);
    if (respawn && (!first || respawn.at < first.t)) return { kind: 'respawn', side: respawn.side, t: respawn.at };
    if (goal <= t && (!first || goal < first.t)) return { kind: 'goal', t: goal };
    if (first) return first;
    previous = t;
    if (t >= options.until) break;
  }
  return { kind: 'end', t: options.until };
}

function safeStep(scene: Scene, t: number, options: LegOptions): number {
  let step = MAX_STEP;
  const centers = SIDES.filter(side => visible(scene.cars[side], t)).map(side => {
    const state = stateAt(scene.cars[side], t);
    return { center: centerOf(state), speed: state.speed + Math.abs(state.vz) };
  });
  if (!options.ghost) {
    const ball = ballAt(scene.ball, t);
    const ballSpeed = norm3(ball.v[0], ball.v[1], ball.v[2]) + SPEED_MARGIN;
    for (const car of centers) {
      const gap = norm3(car.center[0] - ball.p[0], car.center[1] - ball.p[1], car.center[2] - ball.p[2]) - CONTACT_DISTANCE;
      step = Math.min(step, gap / (car.speed + ballSpeed));
    }
  }
  if (options.ram && centers.length === 2) {
    const [a, b] = centers;
    const gap = norm3(a.center[0] - b.center[0], a.center[1] - b.center[1], a.center[2] - b.center[2]) - DEMO_DISTANCE;
    step = Math.min(step, gap / (a.speed + b.speed + SPEED_MARGIN));
  }
  return Math.max(SCAN_STEP, step);
}

export function marksBetween(scene: Scene, t0: number, t1: number): Mark[] {
  const marks: Mark[] = [];
  for (let sample = Math.floor(t0 / SAMPLE + 1e-9) * SAMPLE + SAMPLE; sample < t1 - 1e-9; sample += SAMPLE) marks.push({ t: sample });
  const segments = scene.ball.segments;
  for (let index = segmentIndexAt(scene.ball, t0); index < segments.length && segments[index].t1 < t1 - 1e-9; index++) {
    if (segments[index].t1 > t0 + 1e-9) marks.push({ t: segments[index].t1 });
  }
  for (const side of SIDES) {
    const hop = scene.cars[side].hop;
    if (!hop) continue;
    if (hop.start > t0 - 1e-9 && hop.start < t1 - 1e-9) marks.push({ t: hop.start, takeoff: { [side]: hop.kind } });
    for (const at of [hop.thrustUntil, hop.land]) if (at > t0 + 1e-9 && at < t1 - 1e-9 && at > hop.start) marks.push({ t: at });
  }
  marks.sort((left, right) => left.t - right.t);
  return marks;
}
