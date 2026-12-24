import { CAR } from './physics/constants';
import { clamp, frameIndexAt, lerpAngle, other, smooth, type CarPose, type Interpolation } from './motion-frames';
import type { BallPosition, KickoffCarKinematics, KickoffGameReplay, KickoffKeyframe, KickoffSide } from '../rocket-league.types';

type FlightKind = 'jump' | 'flip' | 'aerial';

interface Flight {
  kind: FlightKind;
  start: number;
  land: number;
}

interface Track {
  headings: number[];
  flights: Flight[];
  hidden: [number, number][];
}

const STILL = 0.3;
const GROUND = 1e-3;
const FLIP_SPIN = 0.55;
const JUMP_PITCH = 0.25;
const AERIAL_PITCH = 0.9;
const AERIAL_EASE = 0.2;
const KICKOFF_HEADING: Record<KickoffSide, number> = { a: 0, b: Math.PI };
const FLIGHTS: readonly string[] = ['jump', 'flip', 'aerial'];

const kinematics = (frame: KickoffKeyframe, side: KickoffSide): Required<KickoffCarKinematics> => {
  const [vx, vy, z = 0, vz = 0] = frame.kin?.[side] ?? [0, 0];
  return [vx, vy, z, vz];
};
const breaks = (frame: KickoffKeyframe, side: KickoffSide) => Boolean(frame.cut) || frame.respawn === side;
const takesOff = (frame: KickoffKeyframe, side: KickoffSide) => {
  const [, , z, vz] = kinematics(frame, side);
  return FLIGHTS.includes(frame.act?.[side] ?? '') && z <= GROUND && vz > 0;
};
const grounded = (frame: KickoffKeyframe, side: KickoffSide) => {
  const [, , z, vz] = kinematics(frame, side);
  return z <= GROUND && vz <= 0;
};

function accelerated(p0: number, v0: number, p1: number, span: number, dt: number): number {
  const ratio = dt / span;
  return p0 + v0 * dt + (p1 - p0 - v0 * span) * ratio * ratio;
}

function hermite(p0: number, m0: number, p1: number, m1: number, s: number): [number, number] {
  const s2 = s * s;
  const s3 = s2 * s;
  const position = (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
  const slope = (6 * s2 - 6 * s) * p0 + (3 * s2 - 4 * s + 1) * m0 + (-6 * s2 + 6 * s) * p1 + (3 * s2 - 2 * s) * m1;
  return [position, slope];
}

function headingsOf(keyframes: readonly KickoffKeyframe[], side: KickoffSide): number[] {
  const own = keyframes.map(frame => {
    const [vx, vy] = kinematics(frame, side);
    return Math.hypot(vx, vy) > STILL ? Math.atan2(vy, vx) : null;
  });
  let run = 0;
  const runs = keyframes.map((frame, index) => (index > 0 && breaks(frame, side) ? ++run : run));
  const fill = (order: number[]) => {
    let last: number | null = null;
    let lastRun = -1;
    for (const index of order) {
      if (runs[index] !== lastRun) {
        last = null;
        lastRun = runs[index];
      }
      if (own[index] === null) own[index] = last;
      else last = own[index];
    }
  };
  const order = keyframes.map((_, index) => index);
  fill(order);
  fill(order.reverse());
  return own.map(heading => heading ?? KICKOFF_HEADING[side]);
}

function flightsOf(keyframes: readonly KickoffKeyframe[], side: KickoffSide, duration: number): Flight[] {
  const flights: Flight[] = [];
  keyframes.forEach((frame, index) => {
    if (!takesOff(frame, side)) return;
    const landing = keyframes.slice(index + 1).find(next => grounded(next, side) || breaks(next, side));
    flights.push({ kind: frame.act![side] as FlightKind, start: frame.t, land: landing?.t ?? duration });
  });
  return flights;
}

function demolitions(replay: KickoffGameReplay, side: KickoffSide): [number, number][] {
  return replay.events
    .filter(event => event.kind === 'demo' && event.side === other(side))
    .map(event => [event.t, replay.keyframes.find(frame => frame.respawn === side && frame.t >= event.t)?.t ?? replay.duration + 1]);
}

function ballAt(keyframes: readonly KickoffKeyframe[], t: number): BallPosition {
  const index = frameIndexAt(keyframes, t);
  const from = keyframes[index];
  const to = keyframes[index + 1];
  const span = to ? to.t - from.t : 0;
  if (!to || to.cut || span <= 0) return [from.ball[0], from.ball[1], from.ball[2]];
  const dt = clamp(t - from.t, 0, span);
  const velocity = from.bv ?? [0, 0, 0];
  return [
    accelerated(from.ball[0], velocity[0], to.ball[0], span, dt),
    accelerated(from.ball[1], velocity[1], to.ball[1], span, dt),
    Math.max(0, accelerated(from.ball[2], velocity[2], to.ball[2], span, dt)),
  ];
}

function pitchOf(flight: Flight | undefined, t: number, vz: number): number {
  if (!flight) return 0;
  const elapsed = t - flight.start;
  if (flight.kind === 'flip') return -2 * Math.PI * smooth(clamp(elapsed / FLIP_SPIN, 0, 1));
  if (flight.kind === 'jump') return JUMP_PITCH * Math.sin(Math.PI * clamp(elapsed / (flight.land - flight.start), 0, 1));
  const ease = clamp(Math.min(elapsed, flight.land - t) / AERIAL_EASE, 0, 1);
  return AERIAL_PITCH * clamp(vz / CAR.aerialSpeed, -0.3, 1) * ease;
}

function carAt(keyframes: readonly KickoffKeyframe[], track: Track, side: KickoffSide, t: number): CarPose {
  const index = frameIndexAt(keyframes, t);
  const from = keyframes[index];
  const to = keyframes[index + 1];
  const [vx0, vy0, z0, vz0] = kinematics(from, side);
  let x = from[side][0];
  let y = from[side][1];
  let z = z0;
  let vz = vz0;
  let heading = track.headings[index];
  const span = to ? to.t - from.t : 0;
  if (to && span > 0 && !breaks(to, side)) {
    const dt = clamp(t - from.t, 0, span);
    const s = dt / span;
    const [vx1, vy1, z1] = kinematics(to, side);
    const [px, dx] = hermite(from[side][0], vx0 * span, to[side][0], vx1 * span, s);
    const [py, dy] = hermite(from[side][1], vy0 * span, to[side][1], vy1 * span, s);
    x = clamp(px, -CAR.limit[0], CAR.limit[0]);
    y = clamp(py, -CAR.limit[1], CAR.limit[1]);
    z = Math.max(0, accelerated(z0, vz0, z1, span, dt));
    vz = vz0 + (2 * (z1 - z0 - vz0 * span) * dt) / (span * span);
    heading = Math.hypot(dx, dy) / span > STILL ? Math.atan2(dy, dx) : lerpAngle(track.headings[index], track.headings[index + 1], smooth(s));
  }
  const flight = track.flights.find(candidate => t >= candidate.start && t < candidate.land);
  const act = from.act?.[side];
  const boosting = act === 'boost' || act === 'demo' || (act === 'aerial' && takesOff(from, side));
  return {
    x,
    y,
    z,
    heading,
    pitch: pitchOf(flight, t, vz),
    visible: !track.hidden.some(([start, end]) => t >= start && t < end),
    boosting,
    action: flight?.kind ?? (boosting ? 'boost' : null),
  };
}

export function physicsInterpolation(replay: KickoffGameReplay): Interpolation {
  const { keyframes } = replay;
  const track = (side: KickoffSide): Track => ({
    headings: headingsOf(keyframes, side),
    flights: flightsOf(keyframes, side, replay.duration),
    hidden: demolitions(replay, side),
  });
  const tracks: Record<KickoffSide, Track> = { a: track('a'), b: track('b') };
  return {
    keyframes,
    touches: keyframes.flatMap(frame => (frame.touch ? [{ t: frame.t, side: frame.touch, at: frame.ball }] : [])),
    ball: t => ballAt(keyframes, t),
    car: (side, t) => carAt(keyframes, tracks[side], side, t),
  };
}
