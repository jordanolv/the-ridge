import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { CameraMode } from '../stage/renderer';
import { BroadcastDirector, smoothDamp, type Damped, type FieldSize, type Shot, type ShotInput, type Vec3 } from './broadcast-camera.ts';

export interface RigCar {
  x: number;
  y: number;
  z: number;
  heading: number;
  visible: boolean;
}

export interface RigInput extends ShotInput {
  mode: CameraMode;
  focus: KickoffSide;
  focusCar: RigCar;
}

export const CHASE = {
  ballDistance: 12,
  ballHeight: 5.5,
  carDistance: 11.5,
  carHeight: 4.8,
  carLookAhead: 14,
  fov: 62,
  wallMargin: 1.5,
} as const;

export const TRANSITION_SECONDS = 0.6;
const CHASE_POSITION_TIME = 0.22;
const CHASE_TARGET_TIME = 0.1;
const HEADING_TIME = 0.18;
const TELEPORT_JUMP = 32;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damped = (value = 0): Damped => ({ value, velocity: 0 });
const ease = (value: number) => value * value * (3 - 2 * value);
const mix = (from: Vec3, to: Vec3, ratio: number): Vec3 => [0, 1, 2].map(axis => from[axis] + (to[axis] - from[axis]) * ratio) as Vec3;

interface Framing {
  position: Vec3;
  target: Vec3;
  fov: number;
}

class ChaseCamera {
  private readonly position = [damped(), damped(), damped()];
  private readonly target = [damped(), damped(), damped()];
  private heading: Damped | null = null;
  private anchor: RigCar | null = null;
  private hidden = false;
  private ball: Vec3 = [0, 0, 0];
  private primed = false;

  private readonly field: FieldSize;

  constructor(field: FieldSize) {
    this.field = field;
  }

  reset() {
    this.primed = false;
    this.heading = null;
    this.anchor = null;
    this.hidden = false;
  }

  frame(mode: 'ball' | 'car', input: RigInput, dt: number): Framing & { cut: boolean } {
    const car = input.focusCar;
    const jumped = this.anchor !== null && Math.hypot(car.x - this.anchor.x, car.y - this.anchor.y) > TELEPORT_JUMP;
    const respawned = car.visible && this.primed && (this.hidden || jumped);
    this.hidden = !car.visible;
    if (car.visible || !this.anchor) this.anchor = { ...car };
    if (input.ballVisible || !this.primed) this.ball = [input.ball[0], input.ball[1], input.ball[2]];
    const anchor = this.anchor;
    if (!this.heading || respawned) this.heading = damped(anchor.heading);
    else this.heading.value += Math.atan2(Math.sin(anchor.heading - this.heading.value), Math.cos(anchor.heading - this.heading.value)) * (1 - Math.exp(-dt / HEADING_TIME));
    const framing = mode === 'ball' ? this.ballFraming(anchor) : this.carFraming(anchor, this.heading.value);
    const cut = !this.primed || respawned;
    if (cut) {
      framing.position.forEach((value, axis) => Object.assign(this.position[axis], damped(value)));
      framing.target.forEach((value, axis) => Object.assign(this.target[axis], damped(value)));
      this.primed = true;
    }
    const position = [0, 1, 2].map(axis => smoothDamp(this.position[axis], framing.position[axis], CHASE_POSITION_TIME, dt)) as Vec3;
    const target = [0, 1, 2].map(axis => smoothDamp(this.target[axis], framing.target[axis], CHASE_TARGET_TIME, dt)) as Vec3;
    return { position: this.inside(position), target, fov: framing.fov, cut };
  }

  private ballFraming(car: RigCar): Framing {
    let dx = car.x - this.ball[0];
    let dy = car.y - this.ball[1];
    const length = Math.hypot(dx, dy);
    if (length < 1) {
      dx = -Math.cos(car.heading);
      dy = -Math.sin(car.heading);
    } else {
      dx /= length;
      dy /= length;
    }
    return {
      position: [car.x + dx * CHASE.ballDistance, car.z + CHASE.ballHeight + Math.min(6, this.ball[2] * 0.25), car.y + dy * CHASE.ballDistance],
      target: [this.ball[0], this.ball[2] + 1.5, this.ball[1]],
      fov: CHASE.fov,
    };
  }

  private carFraming(car: RigCar, heading: number): Framing {
    const forward = [Math.cos(heading), Math.sin(heading)];
    return {
      position: [car.x - forward[0] * CHASE.carDistance, car.z + CHASE.carHeight, car.y - forward[1] * CHASE.carDistance],
      target: [car.x + forward[0] * CHASE.carLookAhead, car.z + 1.5, car.y + forward[1] * CHASE.carLookAhead],
      fov: CHASE.fov,
    };
  }

  private inside([x, height, y]: Vec3): Vec3 {
    const margin = CHASE.wallMargin;
    return [clamp(x, -this.field.halfLength - margin * 4, this.field.halfLength + margin * 4), clamp(height, 1.2, this.field.ceiling + 6), clamp(y, -this.field.halfWidth + margin, this.field.halfWidth - margin)];
  }
}

interface Blend {
  from: Framing;
  elapsed: number;
}

export interface RigShot extends Shot {
  mode: CameraMode;
  blending: boolean;
}

export class CameraRig {
  private readonly broadcast: BroadcastDirector;
  private readonly chase: ChaseCamera;
  private mode: CameraMode | null = null;
  private focus: KickoffSide | null = null;
  private blend: Blend | null = null;
  private last: Framing | null = null;

  constructor(field: FieldSize) {
    this.broadcast = new BroadcastDirector(field);
    this.chase = new ChaseCamera(field);
  }

  frame(input: RigInput, dt: number): RigShot {
    const step = clamp(dt, 0, 0.1);
    const switched = this.mode !== null && (this.mode !== input.mode || (input.mode !== 'broadcast' && this.focus !== input.focus));
    if (switched) {
      this.chase.reset();
      if (this.last) this.blend = { from: this.last, elapsed: 0 };
    }
    this.mode = input.mode;
    this.focus = input.focus;

    const wide = this.broadcast.frame(input, step);
    const live = input.mode === 'broadcast' ? { ...wide } : { ...this.chase.frame(input.mode, input, step), phase: wide.phase, shake: 0 };
    if (input.mode !== 'broadcast' && live.cut && !switched) this.blend = null;
    if (input.mode === 'broadcast' && wide.cut) this.blend = null;

    let framing: Framing = live;
    if (this.blend) {
      this.blend.elapsed += step;
      const ratio = ease(clamp(this.blend.elapsed / TRANSITION_SECONDS, 0, 1));
      framing = { position: mix(this.blend.from.position, live.position, ratio), target: mix(this.blend.from.target, live.target, ratio), fov: this.blend.from.fov + (live.fov - this.blend.from.fov) * ratio };
      if (ratio >= 1) this.blend = null;
    }
    this.last = { position: [...framing.position], target: [...framing.target], fov: framing.fov };
    return { phase: live.phase, position: framing.position, target: framing.target, fov: framing.fov, cut: live.cut && !this.blend, shake: live.shake, mode: input.mode, blending: this.blend !== null };
  }
}
