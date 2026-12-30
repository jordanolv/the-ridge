import { ballAt, type BallPath, type BallState } from './ball';
import { apexOf, heightAt, makeHop, riseTime, type Car, type CarState, type Hop, type HopKind } from './car';
import { ARENA, BALL, CAR, CONTACT_DISTANCE } from './constants';
import { fastestRoute, insideArena, retimed, type Route } from './route';
import { norm2, unit2, type V2, type V3 } from './vector';

export type ReachStyle = 'ground' | HopKind;

export interface Intent {
  outgoing: (ball: BallState) => V3;
  flexible: boolean;
  prefer?: ReachStyle;
  allowAerial?: boolean;
  minHeight?: number;
  contactSpeed?: number;
  maxX?: number;
  deadline?: number;
  earliest?: number;
  allowed?: (ball: BallState) => boolean;
}

export interface ReachPlan {
  t: number;
  route: Route;
  hop: Hop | null;
}

const HORIZON = 7;
const FIRST_LOOK = 0.12;
const SCAN = 0.25;
const REFINE = 4;
const REAL_CHECKS = 2;
const RANK_PENALTY = 0.08;
const GOAL_ZONE = 12;
const LEAP = 0.5;
const REACH = CONTACT_DISTANCE - 0.3;
const UNDER_BALL = 0.9;
const GROUND_HEIGHT = 3.4;
const AERIAL_HEIGHT = 14;
const FLIP_LEAD = 0.22;
const CLOSING_MARGIN = 2;
const FLEXIBLE_TURNS = [0, 0.5, -0.5];
const DIRECT_TURNS = [0, 0.6, -0.6];
const SIDEWAYS: V2[] = [[0, 1], [0, -1]];
const STRICT_TURNS = [0, 0.12, -0.12];

interface Lift {
  kind: HopKind | null;
  takeoff: number;
  thrust: number;
  z: number;
}

function liftFor(car: Car, t0: number, contact: number, height: number, intent: Intent): Lift | null {
  if (intent.minHeight !== undefined && height < intent.minHeight) return null;
  if (car.hop && contact < car.hop.land) return { kind: null, takeoff: contact, thrust: 0, z: heightAt(car.hop, contact).z };
  const grounded = (takeoff: number) => takeoff >= t0 + 0.02 && (!car.hop || takeoff >= car.hop.land);
  if (height <= GROUND_HEIGHT) {
    if (intent.prefer === 'flip' && grounded(contact - FLIP_LEAD)) {
      const hop = makeHop('flip', contact - FLIP_LEAD);
      return { kind: 'flip', takeoff: contact - FLIP_LEAD, thrust: 0, z: heightAt(hop, contact).z };
    }
    return { kind: null, takeoff: contact, thrust: 0, z: 0 };
  }
  const wanted = height - CAR.centerHeight - UNDER_BALL;
  if (wanted <= apexOf('jump') - 0.05) {
    const rise = riseTime('jump', wanted);
    if (rise === null || !grounded(contact - rise)) return null;
    return { kind: 'jump', takeoff: contact - rise, thrust: 0, z: wanted };
  }
  if (!intent.allowAerial || height > AERIAL_HEIGHT) return null;
  const rise = riseTime('aerial', wanted);
  if (rise === null || !grounded(contact - rise)) return null;
  return { kind: 'aerial', takeoff: contact - rise, thrust: rise + 0.1, z: wanted };
}

const rotate = (v: V2, angle: number): V2 => [v[0] * Math.cos(angle) - v[1] * Math.sin(angle), v[0] * Math.sin(angle) + v[1] * Math.cos(angle)];

export function planReach(car: Car, state: CarState, t0: number, path: BallPath, intent: Intent): ReachPlan | null {
  const maxX = intent.maxX ?? ARENA.halfLength - BALL.radius;
  const cruise = Math.min(CAR.maxSpeed, intent.contactSpeed ?? CAR.maxSpeed);
  const from = { p: state.p, heading: state.heading };
  const closed = (t: number) => (intent.deadline !== undefined && t > intent.deadline) || (path.goal !== null && t >= path.goal.t);

  const attempt = (ahead: number): { plan: ReachPlan | null; gap: number } => {
    const t = t0 + ahead;
    const ball = ballAt(path, t);
    const lift = Math.abs(ball.p[0]) <= maxX && (intent.allowed?.(ball) ?? true) ? liftFor(car, t0, t, ball.p[2], intent) : null;
    const dz = lift ? ball.p[2] - lift.z - CAR.centerHeight : Infinity;
    if (!lift || Math.abs(dz) >= REACH) return { plan: null, gap: 0 };
    const flat = Math.sqrt(REACH * REACH - dz * dz);
    const desired = intent.outgoing(ball);
    const impulse: V2 = [desired[0] - ball.v[0], desired[1] - ball.v[1]];
    const direct = unit2([ball.p[0] - state.p[0], ball.p[1] - state.p[1]]);
    const base = norm2(impulse[0], impulse[1]) > 1 ? unit2(impulse) : direct;
    const normals = intent.flexible ? [...FLEXIBLE_TURNS.map(turn => rotate(base, turn)), ...DIRECT_TURNS.map(turn => rotate(direct, turn)), ...SIDEWAYS] : STRICT_TURNS.map(turn => rotate(base, turn));
    const options: { normal: V2; spot: V2; closing: number; bound: number }[] = [];
    const ownGoal = Math.abs(ball.p[0]) > ARENA.halfLength - GOAL_ZONE && Math.abs(ball.p[1]) < ARENA.goalHalfWidth + GOAL_ZONE / 2 ? Math.sign(ball.p[0]) : 0;
    normals.forEach((normal, rank) => {
      if (ownGoal && normal[0] * ownGoal > 0 && intent.flexible) return;
      const spot: V2 = [ball.p[0] - normal[0] * flat, ball.p[1] - normal[1] * flat];
      if (!insideArena(spot, -0.3)) return;
      const closing = Math.max(CAR.minSpeed, ball.v[0] * normal[0] + ball.v[1] * normal[1] + CLOSING_MARGIN);
      if (closing > cruise) return;
      const bound = norm2(spot[0] - state.p[0], spot[1] - state.p[1]) / CAR.maxSpeed + rank * RANK_PENALTY;
      options.push({ normal, spot, closing, bound });
    });
    options.sort((left, right) => left.bound - right.bound);
    let gap = Infinity;
    for (const option of options.slice(0, REAL_CHECKS)) {
      if (option.bound > ahead) {
        gap = Math.min(gap, option.bound - ahead);
        break;
      }
      const route = fastestRoute(t0, from, state.speed, { p: option.spot, heading: Math.atan2(option.normal[1], option.normal[0]) }, cruise, ahead);
      if (route === null) continue;
      if (typeof route === 'number') {
        gap = Math.min(gap, route - ahead);
        continue;
      }
      const exact = retimed(route, state.speed, ahead, option.closing);
      if (!exact) continue;
      return { plan: { t, route: exact, hop: lift.kind ? makeHop(lift.kind, lift.takeoff, lift.thrust) : car.hop }, gap: 0 };
    }
    return { plan: null, gap: gap === Infinity ? 0 : gap };
  };

  const first = Math.max(FIRST_LOOK, (intent.earliest ?? 0) - t0);
  let before = first - SCAN;
  for (let ahead = first; ahead <= first + HORIZON && !closed(t0 + ahead); ) {
    const found = attempt(ahead);
    if (found.plan) {
      let best = found.plan;
      let low = Math.max(first, before);
      let high = ahead;
      for (let step = 0; step < REFINE && high - low > 0.02; step++) {
        const middle = (low + high) / 2;
        const probe = attempt(middle).plan;
        if (probe) {
          best = probe;
          high = middle;
        } else low = middle;
      }
      return best;
    }
    before = ahead;
    ahead += Math.max(SCAN, found.gap * LEAP);
  }
  return null;
}
