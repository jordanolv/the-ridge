import { ARENA, BALL, GRAVITY } from './constants';
import { add3, dot3, norm2, norm3, scale3, sub3, type V3 } from './vector';

export interface BallState {
  p: V3;
  v: V3;
}

export type Surface = 'floor' | 'ceiling' | 'wall' | 'net';
export type BallSegmentEnd = 'bounce' | 'stop' | 'goal' | 'open';

export interface BallSegment {
  t0: number;
  t1: number;
  p: V3;
  v: V3;
  a: V3;
  end: BallSegmentEnd;
  surface?: Surface;
}

export interface BallPath {
  segments: BallSegment[];
  goal: { t: number; side: 'a' | 'b' } | null;
}

interface Plane {
  n: V3;
  d: number;
  surface: Surface;
  valid: (p: V3) => boolean;
  marker?: 'goal';
}

const R = BALL.radius;
const EPS = 1e-7;
const CONTACT_SLACK = 1e-5;
const L = ARENA.halfLength;
const W = ARENA.halfWidth;
const MOUTH = ARENA.goalHalfWidth - R;
const BAR = ARENA.goalHeight - R;
const always = () => true;
const inMouth = (p: V3) => Math.abs(p[1]) <= MOUTH && p[2] <= BAR;
const inGoal = (p: V3) => Math.abs(p[0]) > L - R + 1e-6;

const PLANES: Plane[] = [
  { n: [0, 0, -1], d: -R, surface: 'floor', valid: always },
  { n: [0, 0, 1], d: ARENA.ceiling - R, surface: 'ceiling', valid: always },
  { n: [0, 1, 0], d: W - R, surface: 'wall', valid: always },
  { n: [0, -1, 0], d: W - R, surface: 'wall', valid: always },
  ...[1, -1].flatMap((sign): Plane[] => [
    { n: [sign, 0, 0], d: L - R, surface: 'wall', valid: p => !inMouth(p) },
    { n: [sign, 0, 0], d: L + ARENA.goalDepth - R, surface: 'net', valid: always },
    { n: [sign, 0, 0], d: L + R, surface: 'net', valid: inMouth, marker: 'goal' },
    { n: [0, 0, 1], d: BAR, surface: 'net', valid: p => Math.sign(p[0]) === sign && inGoal(p) },
    ...[1, -1].map((lateral): Plane => ({ n: [0, lateral, 0], d: MOUTH, surface: 'net', valid: p => Math.sign(p[0]) === sign && inGoal(p) })),
    ...[1, -1].map((lateral): Plane => ({ n: [sign / Math.SQRT2, lateral / Math.SQRT2, 0], d: (L + W - ARENA.corner) / Math.SQRT2 - R, surface: 'wall', valid: always })),
  ]),
];

export function grounded(state: BallState): boolean {
  return state.p[2] <= R + 1e-6 && Math.abs(state.v[2]) <= 1e-6;
}

function accelerationOf(state: BallState): V3 {
  if (!grounded(state)) return [0, 0, -GRAVITY];
  const speed = norm2(state.v[0], state.v[1]);
  if (speed <= EPS) return [0, 0, 0];
  return [(-state.v[0] / speed) * BALL.rollingDecel, (-state.v[1] / speed) * BALL.rollingDecel, 0];
}

export function drift(state: BallState, dt: number): BallState {
  return propagate({ ...state, a: accelerationOf(state) }, dt);
}

export function surfacesAt(p: V3, tolerance: number): V3[] {
  return PLANES.filter(plane => !plane.marker && Math.abs(dot3(plane.n, p) - plane.d) <= tolerance && plane.valid(p)).map(plane => plane.n);
}

export function onSurface(p: V3, tolerance: number): boolean {
  return surfacesAt(p, tolerance).length > 0;
}

export function propagate(segment: Pick<BallSegment, 'p' | 'v' | 'a'>, dt: number): BallState {
  return {
    p: add3(add3(segment.p, scale3(segment.v, dt)), scale3(segment.a, 0.5 * dt * dt)),
    v: add3(segment.v, scale3(segment.a, dt)),
  };
}

function firstCrossing(offset: number, rate: number, accel: number): number | null {
  const roots: number[] = [];
  if (Math.abs(accel) < 1e-12) {
    if (Math.abs(rate) > 1e-12) roots.push(-offset / rate);
  } else {
    const discriminant = rate * rate - 2 * accel * offset;
    if (discriminant < 0) return null;
    const root = Math.sqrt(discriminant);
    roots.push((-rate - root) / accel, (-rate + root) / accel);
  }
  let best: number | null = null;
  for (const t of roots) {
    if (t > EPS && rate + accel * t > 0 && (best === null || t < best)) best = t;
  }
  return best;
}

function nextContact(state: BallState, accel: V3, skipGoal: boolean): { t: number; plane: Plane } | null {
  let best: { t: number; plane: Plane } | null = null;
  for (const plane of PLANES) {
    if (plane.marker && skipGoal) continue;
    const t = firstCrossing(dot3(plane.n, state.p) - plane.d, dot3(plane.n, state.v), dot3(plane.n, accel));
    if (t === null || (best && t >= best.t)) continue;
    if (!plane.valid(propagate({ ...state, a: accel }, t).p)) continue;
    best = { t, plane };
  }
  return best;
}

function bounce(state: BallState, plane: Plane): BallState {
  const p = sub3(state.p, scale3(plane.n, dot3(plane.n, state.p) - plane.d));
  const normal = dot3(plane.n, state.v);
  const tangent = sub3(state.v, scale3(plane.n, normal));
  const v = add3(scale3(tangent, BALL.bounceGrip), scale3(plane.n, -BALL.restitution * normal));
  if (plane.surface === 'floor' && v[2] < BALL.settleSpeed) {
    v[2] = 0;
    p[2] = R;
  }
  if (norm3(v[0], v[1], v[2]) < BALL.restSpeed && p[2] <= R + 1e-6) return { p, v: [0, 0, 0] };
  return { p, v };
}

function escaping(state: BallState): Plane | null {
  for (const plane of PLANES) {
    if (plane.marker) continue;
    if (dot3(plane.n, state.p) - plane.d > -CONTACT_SLACK && dot3(plane.n, state.v) > 1e-9 && plane.valid(state.p)) return plane;
  }
  return null;
}

export function traceBall(t0: number, start: BallState, horizon: number): BallPath {
  const segments: BallSegment[] = [];
  let goal: BallPath['goal'] = null;
  let t = t0;
  let state: BallState = { p: [...start.p], v: [...start.v] };
  for (let guard = 0; guard < 400; guard++) {
    for (let fix = 0; fix < 3; fix++) {
      const outside = escaping(state);
      if (!outside) break;
      state = bounce(state, outside);
    }
    const a = accelerationOf(state);
    const speed = norm2(state.v[0], state.v[1]);
    const stopIn = grounded(state) && speed > EPS ? speed / BALL.rollingDecel : null;
    const hit = nextContact(state, a, goal !== null);
    const limit = Math.max(0, horizon - t);
    if ((!hit || hit.t >= limit) && (stopIn === null || stopIn >= limit)) {
      segments.push({ t0: t, t1: Infinity, p: state.p, v: state.v, a, end: 'open' });
      break;
    }
    if (stopIn !== null && (!hit || stopIn <= hit.t)) {
      segments.push({ t0: t, t1: t + stopIn, p: state.p, v: state.v, a, end: 'stop' });
      const stopped = propagate({ ...state, a }, stopIn);
      t += stopIn;
      state = { p: [stopped.p[0], stopped.p[1], R], v: [0, 0, 0] };
      continue;
    }
    const contact = hit!;
    const moved = propagate({ ...state, a }, contact.t);
    if (contact.plane.marker) {
      segments.push({ t0: t, t1: t + contact.t, p: state.p, v: state.v, a, end: 'goal' });
      goal = { t: t + contact.t, side: contact.plane.n[0] > 0 ? 'a' : 'b' };
      t += contact.t;
      state = moved;
      continue;
    }
    segments.push({ t0: t, t1: t + contact.t, p: state.p, v: state.v, a, end: 'bounce', surface: contact.plane.surface });
    t += contact.t;
    state = bounce(moved, contact.plane);
  }
  if (segments.length === 0 || segments[segments.length - 1].t1 !== Infinity) {
    segments.push({ t0: t, t1: Infinity, p: [state.p[0], state.p[1], Math.max(R, state.p[2])], v: [0, 0, 0], a: [0, 0, 0], end: 'open' });
  }
  return { segments, goal };
}

export function segmentIndexAt(path: BallPath, t: number): number {
  const { segments } = path;
  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (segments[mid].t0 <= t) low = mid;
    else high = mid - 1;
  }
  return low;
}

export function ballAt(path: BallPath, t: number): BallState {
  const segment = path.segments[segmentIndexAt(path, t)];
  return propagate(segment, Math.max(0, t - segment.t0));
}
