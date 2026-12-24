import { CAR } from './constants';
import { norm2, type V2 } from './vector';

export interface Pose {
  p: V2;
  heading: number;
}

export interface Motion extends Pose {
  speed: number;
  accel: number;
}

type Turn = -1 | 0 | 1;

interface Piece {
  turn: Turn;
  length: number;
  from: Pose;
}

interface Phase {
  t: number;
  s: number;
  v: number;
  a: number;
}

export interface Route {
  t0: number;
  origin: Pose;
  radius: number;
  pieces: Piece[];
  length: number;
  phases: Phase[];
  duration: number;
  stop: boolean;
  cap: number;
}

type Solution = [number, number, number];

interface Word {
  turns: [Turn, Turn, Turn];
  solve: (d: number, alpha: number, beta: number) => Solution | null;
}

const TAU = 2 * Math.PI;
const SIGNIFICANT_ARC = 0.35;
const WALL_SAMPLE = 2;
const WALL_TOUCH = 1e-6;
const SEARCH_STEPS = 24;

const mod2pi = (angle: number) => angle - TAU * Math.floor(angle / TAU);

export const turnRadius = (speed: number) => CAR.turnRadius + CAR.turnRadiusPerSpeed * speed;
const arcSpeed = (radius: number) => Math.max(CAR.minSpeed * 3, (radius - CAR.turnRadius) / CAR.turnRadiusPerSpeed);
const RADII = [turnRadius(CAR.maxSpeed), turnRadius(CAR.boostSpeed), turnRadius(7)];

const WORDS: Word[] = [
  {
    turns: [1, 0, 1],
    solve: (d, a, b) => {
      const squared = 2 + d * d - 2 * Math.cos(a - b) + 2 * d * (Math.sin(a) - Math.sin(b));
      if (squared < 0) return null;
      const angle = Math.atan2(Math.cos(b) - Math.cos(a), d + Math.sin(a) - Math.sin(b));
      return [mod2pi(angle - a), Math.sqrt(squared), mod2pi(b - angle)];
    },
  },
  {
    turns: [-1, 0, -1],
    solve: (d, a, b) => {
      const squared = 2 + d * d - 2 * Math.cos(a - b) + 2 * d * (Math.sin(b) - Math.sin(a));
      if (squared < 0) return null;
      const angle = Math.atan2(Math.cos(a) - Math.cos(b), d - Math.sin(a) + Math.sin(b));
      return [mod2pi(a - angle), Math.sqrt(squared), mod2pi(angle - b)];
    },
  },
  {
    turns: [1, 0, -1],
    solve: (d, a, b) => {
      const squared = -2 + d * d + 2 * Math.cos(a - b) + 2 * d * (Math.sin(a) + Math.sin(b));
      if (squared < 0) return null;
      const p = Math.sqrt(squared);
      const angle = Math.atan2(-Math.cos(a) - Math.cos(b), d + Math.sin(a) + Math.sin(b)) - Math.atan2(-2, p);
      return [mod2pi(angle - a), p, mod2pi(angle - mod2pi(b))];
    },
  },
  {
    turns: [-1, 0, 1],
    solve: (d, a, b) => {
      const squared = -2 + d * d + 2 * Math.cos(a - b) - 2 * d * (Math.sin(a) + Math.sin(b));
      if (squared < 0) return null;
      const p = Math.sqrt(squared);
      const angle = Math.atan2(Math.cos(a) + Math.cos(b), d - Math.sin(a) - Math.sin(b)) - Math.atan2(2, p);
      return [mod2pi(a - angle), p, mod2pi(b - angle)];
    },
  },
  {
    turns: [-1, 1, -1],
    solve: (d, a, b) => {
      const cosine = (6 - d * d + 2 * Math.cos(a - b) + 2 * d * (Math.sin(a) - Math.sin(b))) / 8;
      if (Math.abs(cosine) > 1) return null;
      const phi = Math.atan2(Math.cos(a) - Math.cos(b), d - Math.sin(a) + Math.sin(b));
      const p = mod2pi(TAU - Math.acos(cosine));
      const t = mod2pi(a - phi + mod2pi(p / 2));
      return [t, p, mod2pi(a - b - t + mod2pi(p))];
    },
  },
  {
    turns: [1, -1, 1],
    solve: (d, a, b) => {
      const cosine = (6 - d * d + 2 * Math.cos(a - b) + 2 * d * (Math.sin(b) - Math.sin(a))) / 8;
      if (Math.abs(cosine) > 1) return null;
      const phi = Math.atan2(Math.cos(a) - Math.cos(b), d + Math.sin(a) - Math.sin(b));
      const p = mod2pi(TAU - Math.acos(cosine));
      const t = mod2pi(-a - phi + p / 2);
      return [t, p, mod2pi(mod2pi(b) - a - t + mod2pi(p))];
    },
  },
];

export function insideArena(p: readonly number[], margin = 0): boolean {
  const [x, y] = p;
  return Math.abs(x) <= CAR.limit[0] - margin && Math.abs(y) <= CAR.limit[1] - margin && (Math.abs(x) + Math.abs(y)) / Math.SQRT2 <= CAR.cornerLimit - margin;
}

export function clampToArena(p: readonly number[], margin = 0): V2 {
  let x = Math.max(-CAR.limit[0] + margin, Math.min(CAR.limit[0] - margin, p[0]));
  let y = Math.max(-CAR.limit[1] + margin, Math.min(CAR.limit[1] - margin, p[1]));
  const excess = (Math.abs(x) + Math.abs(y)) / Math.SQRT2 - (CAR.cornerLimit - margin);
  if (excess > 0) {
    x -= (Math.sign(x) * excess) / Math.SQRT2;
    y -= (Math.sign(y) * excess) / Math.SQRT2;
  }
  return [x, y];
}

function advance(from: Pose, turn: Turn, radius: number, distance: number): Pose {
  const { p, heading } = from;
  if (turn === 0) return { p: [p[0] + Math.cos(heading) * distance, p[1] + Math.sin(heading) * distance], heading };
  const cx = p[0] - turn * radius * Math.sin(heading);
  const cy = p[1] + turn * radius * Math.cos(heading);
  const next = heading + (turn * distance) / radius;
  return { p: [cx + turn * radius * Math.sin(next), cy - turn * radius * Math.cos(next)], heading: next };
}

function piecesOf(from: Pose, radius: number, word: Word, solution: Solution): Piece[] {
  const pieces: Piece[] = [];
  let pose = from;
  for (let index = 0; index < 3; index++) {
    const length = solution[index] * radius;
    if (length < 1e-6) continue;
    pieces.push({ turn: word.turns[index], length, from: pose });
    pose = advance(pose, word.turns[index], radius, length);
  }
  return pieces;
}

function excursion(pieces: Piece[], radius: number): number {
  let worst = 0;
  const check = (p: V2) => {
    if (insideArena(p, -0.3)) return;
    const inside = clampToArena(p);
    worst = Math.max(worst, norm2(p[0] - inside[0], p[1] - inside[1]));
  };
  for (const piece of pieces) {
    const end = advance(piece.from, piece.turn, radius, piece.length);
    check(piece.from.p);
    check(end.p);
    if (piece.turn === 0) continue;
    const cx = piece.from.p[0] - piece.turn * radius * Math.sin(piece.from.heading);
    const cy = piece.from.p[1] + piece.turn * radius * Math.cos(piece.from.heading);
    if (insideArena([Math.abs(cx) + radius, Math.abs(cy) + radius], -0.3) && insideArena([Math.abs(cx) + radius * Math.SQRT1_2, Math.abs(cy) + radius * Math.SQRT1_2], -0.3)) continue;
    for (let s = WALL_SAMPLE; s < piece.length; s += WALL_SAMPLE) check(advance(piece.from, piece.turn, radius, s).p);
  }
  return worst;
}

interface Candidate {
  radius: number;
  word: Word;
  solution: Solution;
  length: number;
  turning: boolean;
}

function candidates(from: Pose, to: Pose, radius: number): Candidate[] {
  const dx = to.p[0] - from.p[0];
  const dy = to.p[1] - from.p[1];
  const d = norm2(dx, dy) / radius;
  const theta = mod2pi(Math.atan2(dy, dx));
  const alpha = mod2pi(from.heading - theta);
  const beta = mod2pi(to.heading - theta);
  const found: Candidate[] = [];
  for (const word of WORDS) {
    const solution = word.solve(d, alpha, beta);
    if (!solution) continue;
    const turning = word.turns.some((turn, index) => turn !== 0 && solution[index] > SIGNIFICANT_ARC);
    found.push({ radius, word, solution, length: (solution[0] + solution[1] + solution[2]) * radius, turning });
  }
  return found;
}

function firstInside(from: Pose, ordered: Candidate[]): { candidate: Candidate; pieces: Piece[] } | null {
  let scraping: { candidate: Candidate; pieces: Piece[]; excursion: number } | null = null;
  for (const candidate of ordered) {
    const pieces = piecesOf(from, candidate.radius, candidate.word, candidate.solution);
    const outside = excursion(pieces, candidate.radius);
    if (outside === 0) return { candidate, pieces };
    if (!scraping || outside < scraping.excursion) scraping = { candidate, pieces, excursion: outside };
  }
  return scraping;
}

function speedCap(turning: boolean, radius: number, cruise: number): number {
  return Math.max(CAR.minSpeed, Math.min(cruise, CAR.maxSpeed, turning ? arcSpeed(radius) : Infinity));
}

function ramp(v0: number, v1: number, length: number, accel: number, brake: number): { phase: Phase; end: number; s: number } {
  const a = v1 >= v0 ? accel : -brake;
  const distance = (v1 * v1 - v0 * v0) / (2 * a);
  if (distance <= length) return { phase: { t: 0, s: 0, v: v0, a }, end: (v1 - v0) / a, s: distance };
  if (a > 0) {
    const reached = Math.sqrt(v0 * v0 + 2 * a * length);
    return { phase: { t: 0, s: 0, v: v0, a }, end: (reached - v0) / a, s: length };
  }
  const forced = (v1 * v1 - v0 * v0) / (2 * length);
  return { phase: { t: 0, s: 0, v: v0, a: forced }, end: (v1 - v0) / forced, s: length };
}

function travelDuration(length: number, v0: number, cruise: number): number {
  const a = cruise >= v0 ? CAR.accel : -CAR.brake;
  const distance = (cruise * cruise - v0 * v0) / (2 * a);
  if (distance <= length) return (cruise - v0) / a + (length - distance) / Math.max(cruise, 1e-6);
  if (a > 0) return (Math.sqrt(v0 * v0 + 2 * a * length) - v0) / a;
  return (2 * length) / (v0 + cruise);
}

function profile(length: number, v0: number, cruise: number, stop: boolean): { phases: Phase[]; duration: number } {
  if (!stop) {
    const first = ramp(v0, cruise, length, CAR.accel, CAR.brake);
    const reached = first.phase.v + first.phase.a * first.end;
    const phases: Phase[] = first.end > 0 ? [first.phase] : [];
    const cruising = length - first.s;
    const cruiseStart = { t: first.end, s: first.s, v: reached, a: 0 };
    phases.push(cruiseStart);
    return { phases, duration: first.end + (cruising > 1e-9 ? cruising / Math.max(reached, 1e-6) : 0) };
  }
  const softStop = (speed: number) => (speed * speed) / (2 * CAR.softBrake);
  let top = cruise;
  if ((Math.abs(top * top - v0 * v0) / (2 * (top >= v0 ? CAR.accel : CAR.brake))) + softStop(top) > length) {
    const peak = Math.sqrt((length + (v0 * v0) / (2 * CAR.accel)) / (1 / (2 * CAR.accel) + 1 / (2 * CAR.softBrake)));
    if (peak >= v0) top = Math.min(top, peak);
    else {
      const decel = Math.min(CAR.brake, Math.max((v0 * v0) / (2 * Math.max(length, 1e-6)), 1e-3));
      const end = v0 / decel;
      return { phases: [{ t: 0, s: 0, v: v0, a: -decel }, { t: end, s: (v0 * v0) / (2 * decel), v: 0, a: 0 }], duration: end };
    }
  }
  const phases: Phase[] = [];
  let t = 0;
  let s = 0;
  const climb = ramp(v0, top, Infinity, CAR.accel, CAR.brake);
  if (climb.end > 0) {
    phases.push(climb.phase);
    t += climb.end;
    s += climb.s;
  }
  const braking = softStop(top);
  const cruising = Math.max(0, length - s - braking);
  phases.push({ t, s, v: top, a: 0 });
  t += cruising / Math.max(top, 1e-6);
  s += cruising;
  phases.push({ t, s, v: top, a: -CAR.softBrake });
  t += top / CAR.softBrake;
  phases.push({ t, s: s + braking, v: 0, a: 0 });
  return { phases, duration: t };
}

const lengthOf = (pieces: Piece[]) => pieces.reduce((sum, piece) => sum + piece.length, 0);

function build(t0: number, origin: Pose, pieces: Piece[], radius: number, v0: number, cruise: number, stop: boolean): Route {
  const length = lengthOf(pieces);
  const cap = speedCap(pieces.some(piece => piece.turn !== 0 && piece.length / radius > SIGNIFICANT_ARC), radius, cruise);
  const { phases, duration } = profile(length, v0, cap, stop);
  return { t0, origin, radius, pieces, length, phases, duration, stop, cap };
}

export function fastestRoute(t0: number, from: Pose, v0: number, to: Pose, cruise: number, budget = Infinity): Route | number | null {
  const options: { candidate: Candidate; duration: number }[] = [];
  let fastest = Infinity;
  for (const radius of RADII) {
    for (const candidate of candidates(from, to, radius)) {
      const duration = travelDuration(candidate.length, v0, speedCap(candidate.turning, radius, cruise));
      fastest = Math.min(fastest, duration);
      if (duration <= budget) options.push({ candidate, duration });
    }
  }
  if (fastest === Infinity) return null;
  if (!options.length) return fastest;
  options.sort((left, right) => left.duration - right.duration);
  const chosen = firstInside(from, options.map(option => option.candidate));
  return chosen ? build(t0, from, chosen.pieces, chosen.candidate.radius, v0, cruise, false) : null;
}

export function retimed(route: Route, v0: number, duration: number, minimum: number): Route | null {
  if (duration < route.duration - 1e-9) return null;
  let low = minimum;
  let high = route.cap;
  if (profile(route.length, v0, low, false).duration < duration) return null;
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const middle = (low + high) / 2;
    if (profile(route.length, v0, middle, false).duration > duration) low = middle;
    else high = middle;
  }
  const { phases, duration: exact } = profile(route.length, v0, high, false);
  return { ...route, phases, duration: exact, cap: high };
}

export function parkRoute(t0: number, from: Pose, v0: number, target: V2, cruise: number): Route {
  const spot = clampToArena(target, 0.5);
  const distance = norm2(spot[0] - from.p[0], spot[1] - from.p[1]);
  if (distance > 1.5) {
    const to: Pose = { p: spot, heading: Math.atan2(spot[1] - from.p[1], spot[0] - from.p[0]) };
    const ordered = RADII.flatMap(radius => candidates(from, to, radius).sort((left, right) => left.length - right.length));
    const chosen = firstInside(from, ordered);
    if (chosen) return build(t0, from, chosen.pieces, chosen.candidate.radius, v0, cruise, true);
  }
  return brakeRoute(t0, from, v0);
}

export function brakeRoute(t0: number, from: Pose, v0: number): Route {
  const length = (v0 * v0) / (2 * CAR.softBrake);
  const pieces: Piece[] = length > 1e-6 ? [{ turn: 0, length, from }] : [];
  return { t0, origin: from, radius: RADII[0], pieces, length, ...profile(length, v0, 0, true), stop: true, cap: 0 };
}

function poseAlong(route: Route, s: number): Pose {
  let remaining = s;
  for (const piece of route.pieces) {
    if (remaining <= piece.length) return advance(piece.from, piece.turn, route.radius, remaining);
    remaining -= piece.length;
  }
  const last = route.pieces[route.pieces.length - 1];
  const end = last ? advance(last.from, last.turn, route.radius, last.length) : route.origin;
  return advance(end, 0, route.radius, remaining);
}

export function motionAt(route: Route, t: number): Motion {
  const tau = Math.max(0, t - route.t0);
  let phase = route.phases[0];
  for (const candidate of route.phases) if (candidate.t <= tau) phase = candidate;
  const dt = tau - phase.t;
  const speed = Math.max(0, phase.v + phase.a * dt);
  const s = phase.s + phase.v * dt + 0.5 * phase.a * dt * dt;
  const pose = poseAlong(route, phase.a < 0 && speed === 0 ? phase.s + (phase.v * phase.v) / (-2 * phase.a) : s);
  const accel = speed > 0 ? phase.a : 0;
  if (insideArena(pose.p)) return { p: pose.p, heading: pose.heading, speed, accel };
  return { ...slid(pose, speed), accel };
}

function slid(pose: Pose, speed: number): { p: V2; heading: number; speed: number } {
  const p = clampToArena(pose.p);
  const [x, y] = p;
  let vx = Math.cos(pose.heading) * speed;
  let vy = Math.sin(pose.heading) * speed;
  if (Math.abs(x) >= CAR.limit[0] - WALL_TOUCH && vx * x > 0) vx = 0;
  if (Math.abs(y) >= CAR.limit[1] - WALL_TOUCH && vy * y > 0) vy = 0;
  const outward = (vx * Math.sign(x) + vy * Math.sign(y)) / Math.SQRT2;
  if ((Math.abs(x) + Math.abs(y)) / Math.SQRT2 >= CAR.cornerLimit - WALL_TOUCH && outward > 0) {
    vx -= (Math.sign(x) * outward) / Math.SQRT2;
    vy -= (Math.sign(y) * outward) / Math.SQRT2;
  }
  const along = norm2(vx, vy);
  return { p, heading: along > 1e-6 ? Math.atan2(vy, vx) : pose.heading, speed: along };
}
