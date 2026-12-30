import { ARENA, BALL, GRAVITY } from './constants';
import { traceBall } from './ball';
import type { V2, V3 } from './vector';
import { norm2, norm3 } from './vector';

const R = BALL.radius;
const APEX_LIMIT = ARENA.ceiling - R - 1.5;

export function capSpeed(v: V3): V3 {
  const speed = norm3(v[0], v[1], v[2]);
  return speed <= BALL.maxSpeed ? v : [(v[0] * BALL.maxSpeed) / speed, (v[1] * BALL.maxSpeed) / speed, (v[2] * BALL.maxSpeed) / speed];
}

export function lob(from: V3, landing: V2, apex: number): V3 {
  const top = Math.min(APEX_LIMIT, Math.max(apex + R, from[2] + 0.3));
  const vz = Math.sqrt(2 * GRAVITY * (top - from[2]));
  const flight = (vz + Math.sqrt(vz * vz + 2 * GRAVITY * Math.max(0, from[2] - R))) / GRAVITY;
  return capSpeed([(landing[0] - from[0]) / flight, (landing[1] - from[1]) / flight, vz]);
}

export function drive(from: V3, target: V3, speed: number): V3 {
  const distance = norm2(target[0] - from[0], target[1] - from[1]);
  let pace = speed;
  for (let attempt = 0; attempt < 8; attempt++) {
    const flight = Math.max(0.15, distance / pace);
    const vz = (target[2] - from[2] + 0.5 * GRAVITY * flight * flight) / flight;
    const apex = vz > 0 ? from[2] + (vz * vz) / (2 * GRAVITY) : from[2];
    if (apex <= APEX_LIMIT || attempt === 7) return capSpeed([(target[0] - from[0]) / flight, (target[1] - from[1]) / flight, vz]);
    pace *= 1.2;
  }
  return [0, 0, 0];
}

export function roll(from: V3, target: V2, extra = 1.15): V3 {
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  const distance = norm2(dx, dy);
  const speed = Math.min(26, Math.max(8, Math.sqrt(2 * BALL.rollingDecel * distance) * extra));
  const scale = distance < 1e-6 ? 0 : speed / distance;
  return [dx * scale, dy * scale, from[2] > R + 0.05 ? 1.5 : 0];
}

const DANGER_DEPTH = 7;
const DANGER_WIDTH = ARENA.goalHalfWidth + 3;

export function scoresAt(from: V3, velocity: V3, horizon = 14): boolean {
  const path = traceBall(0, { p: from, v: velocity }, horizon);
  if (path.goal) return true;
  const rest = path.segments[path.segments.length - 1].p;
  return Math.abs(rest[0]) > ARENA.halfLength - DANGER_DEPTH && Math.abs(rest[1]) < DANGER_WIDTH;
}

export function keepOutOfGoals(from: V3, velocity: V3): V3 {
  let out = velocity;
  for (let attempt = 0; attempt < 6 && scoresAt(from, out); attempt++) out = [out[0] * 0.75, out[1] * 0.75 + Math.sign(from[1] || 1) * 3, out[2]];
  if (!scoresAt(from, out)) return out;
  const side = Math.sign(from[1] || 1);
  return [0, side * 12, Math.max(out[2], 2)];
}
