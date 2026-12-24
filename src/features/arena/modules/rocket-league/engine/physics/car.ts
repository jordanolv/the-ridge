import { CAR, GRAVITY } from './constants';
import { brakeRoute, motionAt, type Pose, type Route } from './route';
import type { V2, V3 } from './vector';

export type HopKind = 'jump' | 'flip' | 'aerial';

export interface Hop {
  kind: HopKind;
  start: number;
  t0: number;
  z0: number;
  vz0: number;
  thrustUntil: number;
  land: number;
}

export interface Car {
  route: Route;
  hop: Hop | null;
  hiddenUntil: number | null;
  respawn: Pose | null;
}

export interface CarState {
  p: V2;
  heading: number;
  speed: number;
  v: V2;
  z: number;
  vz: number;
  boosting: boolean;
  hop: HopKind | null;
}

const takeoffSpeed = (kind: HopKind) => (kind === 'aerial' ? CAR.aerialSpeed : kind === 'flip' ? CAR.flipSpeed : CAR.jumpSpeed);

export function riseTime(kind: HopKind, height: number): number | null {
  if (kind === 'aerial') {
    const net = CAR.aerialThrust - GRAVITY;
    return (-CAR.aerialSpeed + Math.sqrt(CAR.aerialSpeed * CAR.aerialSpeed + 2 * net * height)) / net;
  }
  const speed = takeoffSpeed(kind);
  const discriminant = speed * speed - 2 * GRAVITY * height;
  return discriminant < 0 ? null : (speed - Math.sqrt(discriminant)) / GRAVITY;
}

export const apexOf = (kind: Exclude<HopKind, 'aerial'>) => (takeoffSpeed(kind) * takeoffSpeed(kind)) / (2 * GRAVITY);

function landing(t0: number, z0: number, vz0: number, thrustUntil: number): number {
  const thrust = Math.max(0, thrustUntil - t0);
  const lift = CAR.aerialThrust - GRAVITY;
  const z1 = z0 + vz0 * thrust + 0.5 * lift * thrust * thrust;
  const vz1 = vz0 + lift * thrust;
  return t0 + thrust + (vz1 + Math.sqrt(vz1 * vz1 + 2 * GRAVITY * z1)) / GRAVITY;
}

export function makeHop(kind: HopKind, t0: number, thrust = 0): Hop {
  const vz0 = takeoffSpeed(kind);
  const thrustUntil = t0 + (kind === 'aerial' ? thrust : 0);
  return { kind, start: t0, t0, z0: 0, vz0, thrustUntil, land: landing(t0, 0, vz0, thrustUntil) };
}

export function heightAt(hop: Hop | null, t: number): { z: number; vz: number; thrusting: boolean } {
  if (!hop || t <= hop.start || t >= hop.land) return { z: 0, vz: 0, thrusting: false };
  if (t <= hop.t0) return { z: hop.z0, vz: hop.vz0, thrusting: false };
  const thrust = Math.min(t, hop.thrustUntil) - hop.t0;
  const lift = CAR.aerialThrust - GRAVITY;
  let z = hop.z0;
  let vz = hop.vz0;
  if (thrust > 0) {
    z += vz * thrust + 0.5 * lift * thrust * thrust;
    vz += lift * thrust;
  }
  const coast = t - Math.max(hop.t0, Math.min(t, hop.thrustUntil));
  z += vz * coast - 0.5 * GRAVITY * coast * coast;
  vz -= GRAVITY * coast;
  return { z: Math.max(0, z), vz, thrusting: t < hop.thrustUntil };
}

export function cutThrust(hop: Hop | null, t: number): Hop | null {
  if (!hop || t >= hop.thrustUntil || t <= hop.t0 || t >= hop.land) return hop;
  const { z, vz } = heightAt(hop, t);
  return { ...hop, t0: t, z0: z, vz0: vz, thrustUntil: t, land: landing(t, z, vz, t) };
}

export function stateAt(car: Car, t: number): CarState {
  const motion = motionAt(car.route, t);
  const { z, vz, thrusting } = heightAt(car.hop, t);
  const flying = car.hop !== null && t > car.hop.start && t < car.hop.land;
  return {
    p: motion.p,
    heading: motion.heading,
    speed: motion.speed,
    v: [Math.cos(motion.heading) * motion.speed, Math.sin(motion.heading) * motion.speed],
    z,
    vz,
    boosting: thrusting || (!flying && motion.accel > 0 && motion.speed > CAR.boostSpeed),
    hop: flying ? car.hop!.kind : null,
  };
}

export const centerOf = (state: CarState): V3 => [state.p[0], state.p[1], state.z + CAR.centerHeight];

export const velocity3 = (state: CarState): V3 => [state.v[0], state.v[1], state.vz];

export const poseOf = (state: CarState): Pose => ({ p: [state.p[0], state.p[1]], heading: state.heading });

export function parkedCar(p: V2, heading: number, t: number): Car {
  return { route: brakeRoute(t, { p, heading }, 0), hop: null, hiddenUntil: null, respawn: null };
}
