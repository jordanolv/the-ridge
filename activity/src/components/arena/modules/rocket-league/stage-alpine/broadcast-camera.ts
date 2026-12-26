import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';

export type Vec3 = [number, number, number];

export interface Damped {
  value: number;
  velocity: number;
}

export function smoothDamp(state: Damped, target: number, smoothTime: number, dt: number): number {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = state.value - target;
  const temp = (state.velocity + omega * change) * dt;
  state.velocity = (state.velocity - omega * temp) * decay;
  state.value = target + (change + temp) * decay;
  return state.value;
}

export interface ShotCar {
  x: number;
  y: number;
  z: number;
  visible: boolean;
}

export interface ShotInput {
  ball: readonly [number, number, number];
  ballVisible: boolean;
  cars: readonly ShotCar[];
  goal: { side: KickoffSide; age: number } | null;
  slow: number;
}

export type ShotPhase = 'play' | 'goal';

export interface Shot {
  phase: ShotPhase;
  position: Vec3;
  target: Vec3;
  fov: number;
  cut: boolean;
  shake: number;
}

export const SIDELINE_DISTANCE = 70;
export const FOV_RANGE = [30, 52] as const;
const MAX_LEAD = 12;
const TELEPORT = 20;
const POSITION_TIME = 0.65;
const TARGET_TIME = 0.28;
const FOV_TIME = 0.9;
const GOAL_SHAKE_SECONDS = 0.6;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damped = (value = 0): Damped => ({ value, velocity: 0 });

export interface FieldSize {
  halfLength: number;
  halfWidth: number;
  goalHeight: number;
  ceiling: number;
}

export class BroadcastDirector {
  private readonly field: FieldSize;
  private readonly position = [damped(), damped(), damped()];
  private readonly target = [damped(), damped(), damped()];
  private readonly fov = damped(40);
  private readonly lead = [damped(), damped()];
  private previousBall: [number, number, number] | null = null;
  private phase: ShotPhase | null = null;

  constructor(field: FieldSize) {
    this.field = field;
  }

  frame(input: ShotInput, dt: number): Shot {
    const step = clamp(dt, 0, 0.1);
    const ball = input.ball;
    const teleported = this.previousBall !== null && Math.hypot(ball[0] - this.previousBall[0], ball[1] - this.previousBall[1]) > TELEPORT;
    this.trackLead(ball, step, teleported);
    this.previousBall = [ball[0], ball[1], ball[2]];

    const phase: ShotPhase = input.goal || (!input.ballVisible && this.phase === 'goal') ? 'goal' : 'play';
    const cut = this.phase !== phase || teleported;
    this.phase = phase;

    const framing = phase === 'goal' ? this.goalFraming(input) : this.playFraming(input);
    if (cut) this.snap(framing);
    const position: Vec3 = [0, 1, 2].map(axis => smoothDamp(this.position[axis], framing.position[axis], POSITION_TIME, step)) as Vec3;
    const target: Vec3 = [0, 1, 2].map(axis => smoothDamp(this.target[axis], framing.target[axis], TARGET_TIME, step)) as Vec3;
    const fov = smoothDamp(this.fov, framing.fov, FOV_TIME, step);
    const shake = input.goal ? Math.max(0, 1 - input.goal.age / GOAL_SHAKE_SECONDS) * 0.45 : 0;
    return { phase, position, target, fov, cut, shake };
  }

  private trackLead(ball: readonly number[], dt: number, teleported: boolean) {
    if (!this.previousBall || teleported || dt <= 0) {
      this.lead.forEach(axis => Object.assign(axis, damped()));
      return;
    }
    for (const axis of [0, 1]) {
      const velocity = (ball[axis] - this.previousBall[axis]) / dt;
      smoothDamp(this.lead[axis], clamp(velocity * 0.35, -MAX_LEAD, MAX_LEAD), 0.4, dt);
    }
  }

  private playFraming({ ball, ballVisible, cars, slow }: ShotInput): Omit<Shot, 'phase' | 'cut' | 'shake'> {
    const visibleCars = cars.filter(car => car.visible);
    const anchor = ballVisible || visibleCars.length === 0 ? ball : [visibleCars.reduce((sum, car) => sum + car.x, 0) / visibleCars.length, visibleCars.reduce((sum, car) => sum + car.y, 0) / visibleCars.length, 0];
    const nearest = visibleCars.reduce<ShotCar | null>((best, car) => (!best || Math.hypot(car.x - anchor[0], car.y - anchor[1]) < Math.hypot(best.x - anchor[0], best.y - anchor[1]) ? car : best), null);
    const focusX = anchor[0] + this.lead[0].value;
    const focusY = anchor[1] + this.lead[1].value;
    const centerX = nearest ? focusX * 0.75 + nearest.x * 0.25 : focusX;
    const centerY = nearest ? focusY * 0.75 + nearest.y * 0.25 : focusY;
    const spread = nearest ? Math.hypot(nearest.x - anchor[0], nearest.y - anchor[1]) : 20;
    const airborne = Math.max(anchor[2], ...visibleCars.map(car => car.z));
    const lift = clamp(airborne, 0, this.field.ceiling) * 0.6;
    return {
      position: [clamp(centerX * 0.78, -this.field.halfLength + 8, this.field.halfLength - 8), 21 + lift + spread * 0.06, SIDELINE_DISTANCE + clamp(centerY, -this.field.halfWidth, this.field.halfWidth) * 0.15],
      target: [centerX, 3 + lift * 0.7, centerY * 0.55],
      fov: clamp(36 + spread * 0.3 + lift * 0.4 - slow * 6, FOV_RANGE[0], FOV_RANGE[1]),
    };
  }

  private goalFraming({ goal, ball }: ShotInput): Omit<Shot, 'phase' | 'cut' | 'shake'> {
    const direction = goal?.side === 'b' ? -1 : goal?.side === 'a' ? 1 : Math.sign(ball[0]) || 1;
    const goalX = direction * this.field.halfLength;
    const dolly = clamp((goal?.age ?? 2.4) / 2.4, 0, 1);
    return {
      position: [goalX - direction * (40 - dolly * 10), 14 - dolly * 3, 34 - dolly * 6],
      target: [goalX - direction * 4, this.field.goalHeight * 0.6, 0],
      fov: 44 - dolly * 6,
    };
  }

  private snap(framing: Omit<Shot, 'phase' | 'cut' | 'shake'>) {
    framing.position.forEach((value, axis) => Object.assign(this.position[axis], damped(value)));
    framing.target.forEach((value, axis) => Object.assign(this.target[axis], damped(value)));
    Object.assign(this.fov, damped(framing.fov));
  }
}
