import type { KickoffCarAction, KickoffCarKinematics, KickoffKeyframe, KickoffSide } from '../../rocket-league.types';
import { attackDirection, MatchLog, other, type EnginePlayer, type PlayResult } from '../match-log';
import { aerialShare, attackerDemoChance, defenderDemoChance, interceptionChance, kickoffWinChance, onTargetChance, OPEN_PLAY, overtimePressure, shotQuality, type PlayContext } from '../odds';
import type { Rng } from '../../../../rng';
import { ballAt, surfacesAt, traceBall, type BallPath, type BallState } from './ball';
import { centerOf, cutThrust, parkedCar, poseOf, stateAt, velocity3, type Car, type CarState } from './car';
import { ARENA, BALL, CAR, CONTACT_DISTANCE } from './constants';
import { planReach, type Intent, type ReachStyle } from './reach';
import { brakeRoute, fastestRoute, parkRoute, retimed } from './route';
import { drive, keepOutOfGoals, lob, roll, scoresAt } from './shots';
import type { GoalSchedule, ScheduledGoal } from './schedule';
import { marksBetween, nextEvent, SIDES, visible, type LegEvent, type LegOptions, type Scene } from './timeline';
import { add3, clamp, distance3, dot3, length3, norm3, scale3, sub3, unit2, unit3, type V2, type V3 } from './vector';

const R = BALL.radius;
const L = ARENA.halfLength;
const GOAL_LINE = L - R + 0.05;
const MOUTH = ARENA.goalHalfWidth - R - 0.7;
const KICKOFF_SPOT: Record<KickoffSide, number> = { a: -38, b: 38 };
const BALL_HORIZON = 16;
const CELEBRATION = 3;
const RESET_PAUSE = 0.6;
const ATTEMPTS = 40;
const REGROUP = 0.6;
const REGROUP_GAP = 7;
const RESTING_SPEED = 1;
const SPAWN_CLEARANCE = 2;
const PLANNED_WINDOW = 0.4;
const SEPARATION = 3;
const PINCH_MARGIN = 0.3;
const WALL_CONTACT = 0.3;
const PINCH_SPEED = 26;
const PINCH_LIFT = 3;
const PINCH_POP = 16;
const REAR_CONTACT = 0.35;
const CONTACT_CONE = 0.5;
const SHOT_LOOKAHEAD = 4;
const DEMO_LOOKAHEAD = 6;
const SETUP_AFTER = 2;
const KEEPER_RETURN = 1.5;
const SHOT_ANGLE = 1.2;
const CHIP_APEX = 7;

interface Aim {
  target: (ball: BallState) => V2;
  cruise: number;
}

interface ShotPlan {
  aerial: boolean;
  result: 'goal' | 'save' | 'miss';
}

interface ShotChoice {
  out: V3;
  keeper: Car;
  clean: boolean;
}

class StrayGoal extends Error {
  constructor(readonly scorer: KickoffSide) {
    super('but imprévu');
  }
}

const TIME_DIGITS = 3;
const POSITION_DIGITS = 2;
const SPEED_DIGITS = 1;

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor + 0;
};

const offWalls = (ball: BallState, out: V3): V3 =>
  surfacesAt(ball.p, WALL_CONTACT).reduce((kept, normal) => sub3(kept, scale3(normal, Math.max(0, dot3(normal, kept)))), out);

const facing = (side: KickoffSide) => (side === 'a' ? 0 : Math.PI);

function pushesAway(out: V3, ball: BallState, car: V3, velocity: V3): boolean {
  const normal = [ball.p[0] - car[0], ball.p[1] - car[1], ball.p[2] - car[2]];
  const impulse = [out[0] - ball.v[0], out[1] - ball.v[1], out[2] - ball.v[2]];
  const along = normal[0] * impulse[0] + normal[1] * impulse[1] + normal[2] * impulse[2];
  const size = norm3(normal[0], normal[1], normal[2]) * norm3(impulse[0], impulse[1], impulse[2]);
  const gap = normal[0] * (out[0] - velocity[0]) + normal[1] * (out[1] - velocity[1]) + normal[2] * (out[2] - velocity[2]);
  return gap > 0 && along >= REAR_CONTACT * size;
}

function deflect(car: V3, velocity: V3, ball: BallState): V3 {
  const normal = [ball.p[0] - car[0], ball.p[1] - car[1], ball.p[2] - car[2]];
  const size = norm3(normal[0], normal[1], normal[2]) || 1;
  const n = [normal[0] / size, normal[1] / size, normal[2] / size];
  const closing = (ball.v[0] - velocity[0]) * n[0] + (ball.v[1] - velocity[1]) * n[1] + (ball.v[2] - velocity[2]) * n[2];
  const push = closing < 0 ? -(1 + BALL.restitution) * closing + 2 : 2;
  return [ball.v[0] + n[0] * push, ball.v[1] + n[1] * push, ball.v[2] + n[2] * push];
}

class Stalled extends Error {}

const FORCED_TRIES = 20;

interface Clearance {
  normal: V3;
  least: number;
}

function clearanceFrom(car: V3, velocity: V3, ball: BallState): Clearance {
  const normal = sub3(ball.p, car);
  const unit = scale3(normal, 1 / (length3(normal) || 1));
  return { normal: unit, least: dot3(unit, velocity) + SEPARATION };
}

function squeezed(out: V3, first: Clearance, second: Clearance): V3 | null {
  const lack = (clearance: Clearance, v: V3) => clearance.least - dot3(clearance.normal, v);
  const pushed = (v: V3, clearance: Clearance) => add3(v, scale3(clearance.normal, Math.max(0, lack(clearance, v))));
  for (const [one, two] of [[first, second], [second, first]]) {
    const candidate = pushed(out, one);
    if (lack(two, candidate) <= 1e-9) return candidate;
  }
  const cross = dot3(first.normal, second.normal);
  const det = 1 - cross * cross;
  if (det < 1e-3) return null;
  const a = lack(first, out);
  const b = lack(second, out);
  const x = (a - cross * b) / det;
  const y = (b - cross * a) / det;
  const result = add3(out, add3(scale3(first.normal, x), scale3(second.normal, y)));
  return length3(result) <= BALL.maxSpeed ? result : null;
}

export class PhysicsMatch extends MatchLog {
  private cars: Record<KickoffSide, Car>;
  private ball: BallPath;

  constructor(
    rng: Rng,
    flair: Rng,
    players: Record<KickoffSide, EnginePlayer>,
    private readonly schedule: GoalSchedule,
  ) {
    super(rng, flair, players, schedule.regulation);
    this.cars = { a: parkedCar([KICKOFF_SPOT.a, 0], facing('a'), 0), b: parkedCar([KICKOFF_SPOT.b, 0], facing('b'), 0) };
    this.ball = traceBall(0, { p: [0, 0, R], v: [0, 0, 0] }, BALL_HORIZON);
  }

  private lastTouch?: { side: KickoffSide; t: number };

  override get overtime(): boolean {
    return this.t >= this.regulation && !this.schedule.regulationPending();
  }

  override get decided(): boolean {
    return super.decided && (!this.schedule.next || this.overtimeStarted);
  }

  private get overtimeStarted(): boolean {
    return this.events.some(event => event.kind === 'overtime');
  }

  private get scene(): Scene {
    return { cars: this.cars, ball: this.ball, lastTouch: this.lastTouch };
  }

  private state(side: KickoffSide, t = this.t): CarState {
    return stateAt(this.cars[side], t);
  }

  private ballNow(): BallState {
    return ballAt(this.ball, this.t);
  }

  private setBall(velocity: V3): void {
    this.ball = traceBall(this.t, { p: this.ballNow().p, v: velocity }, this.t + BALL_HORIZON);
  }

  private refreshBall(): void {
    const last = this.ball.segments[this.ball.segments.length - 1];
    const moving = last.v[0] !== 0 || last.v[1] !== 0 || last.v[2] !== 0;
    if (!this.ball.goal && moving && last.t0 < this.t + BALL_HORIZON / 2) this.ball = traceBall(this.t, this.ballNow(), this.t + BALL_HORIZON);
  }

  private record(t: number, event: { touch?: KickoffSide; act?: Partial<Record<KickoffSide, KickoffCarAction>>; cut?: boolean; respawn?: KickoffSide } = {}): void {
    const ball = ballAt(this.ball, t);
    const cars = { a: stateAt(this.cars.a, t), b: stateAt(this.cars.b, t) };
    const kin = (side: KickoffSide): KickoffCarKinematics => {
      const car = cars[side];
      const hop = this.cars[side].hop;
      const z = round(car.z, POSITION_DIGITS);
      const vz = round(hop && hop.start === t ? hop.vz0 : car.vz, SPEED_DIGITS);
      const vx = round(car.v[0], SPEED_DIGITS);
      const vy = round(car.v[1], SPEED_DIGITS);
      return z === 0 && vz === 0 ? [vx, vy] : [vx, vy, z, vz];
    };
    const frame: KickoffKeyframe = {
      t: round(t, TIME_DIGITS),
      ball: [round(ball.p[0], POSITION_DIGITS), round(ball.p[1], POSITION_DIGITS), round(Math.max(0, ball.p[2] - R), POSITION_DIGITS)],
      a: [round(cars.a.p[0], POSITION_DIGITS), round(cars.a.p[1], POSITION_DIGITS)],
      b: [round(cars.b.p[0], POSITION_DIGITS), round(cars.b.p[1], POSITION_DIGITS)],
      bv: [round(ball.v[0], SPEED_DIGITS), round(ball.v[1], SPEED_DIGITS), round(ball.v[2], SPEED_DIGITS)],
      kin: { a: kin('a'), b: kin('b') },
      ...(event.cut ? { cut: true } : {}),
      ...(event.respawn ? { respawn: event.respawn } : {}),
      ...(event.touch ? { touch: event.touch } : {}),
    };
    const act: Partial<Record<KickoffSide, KickoffCarAction>> = { ...event.act };
    for (const side of SIDES) if (cars[side].boosting && visible(this.cars[side], t) && !act[side]) act[side] = 'boost';
    if (Object.keys(act).length) frame.act = act;
    const previous = this.keyframes[this.keyframes.length - 1];
    if (previous && previous.t === frame.t) {
      const merged: KickoffKeyframe = { ...previous, ...frame };
      if (previous.act || frame.act) merged.act = { ...previous.act, ...frame.act };
      this.keyframes[this.keyframes.length - 1] = merged;
    } else if (!previous || frame.t > previous.t) this.keyframes.push(frame);
  }

  private advance(options: LegOptions): LegEvent {
    this.refreshBall();
    const event = nextEvent(this.scene, this.t, options);
    for (const mark of marksBetween(this.scene, this.t, event.t)) this.record(mark.t, { act: mark.takeoff });
    this.t = event.t;
    if (event.kind === 'respawn') this.respawn(event.side);
    else if (event.kind === 'end') this.record(this.t);
    return event;
  }

  private respawn(side: KickoffSide): void {
    const spot = this.state(side).p;
    const ball = this.ballNow().p;
    const blocked = Math.hypot(ball[0] - spot[0], ball[1] - spot[1]) < CONTACT_DISTANCE + SPAWN_CLEARANCE;
    this.cars[side] = blocked ? parkedCar([spot[0], -spot[1]], facing(side), this.t) : { ...this.cars[side], hiddenUntil: null };
    this.record(this.t, { respawn: side });
  }

  private park(side: KickoffSide, target: V2, cruise: number): void {
    const car = this.cars[side];
    if (!visible(car, this.t)) return;
    const state = this.state(side);
    car.route = parkRoute(this.t, poseOf(state), state.speed, target, cruise);
  }

  private brake(side: KickoffSide): void {
    const car = this.cars[side];
    if (!visible(car, this.t)) return;
    const state = this.state(side);
    car.route = brakeRoute(this.t, poseOf(state), state.speed);
  }

  private position(aims: Partial<Record<KickoffSide, Aim>>, ball: BallState): void {
    for (const [side, aim] of Object.entries(aims) as [KickoffSide, Aim][]) this.park(side, aim.target(ball), aim.cruise);
  }

  private heading(target: V2, cruise = 18): Aim {
    return { target: () => target, cruise };
  }

  private shadow(defender: KickoffSide, depth: number): Aim {
    const goalX = -attackDirection(defender) * L;
    return { target: ball => [ball.p[0] + (goalX - ball.p[0]) * depth, ball.p[1] * 0.45], cruise: 18 };
  }

  private guard(keeper: KickoffSide): Aim {
    const goalX = -attackDirection(keeper) * (L - 4);
    return { target: ball => [goalX, clamp(ball.p[1] * 0.35, -6, 6)], cruise: 20 };
  }

  private beaten(keeper: KickoffSide): Aim {
    const goalX = -attackDirection(keeper) * L;
    const lean = this.flair.chance(0.5) ? 1 : -1;
    const depth = this.flair.range(0.35, 0.55);
    return { target: ball => [ball.p[0] + (goalX - ball.p[0]) * (1 - depth), ball.p[1] * 0.5 + lean * 9], cruise: 20 };
  }

  private follow(side: KickoffSide, distance: number): Aim {
    const back = attackDirection(side);
    return { target: ball => [ball.p[0] - back * distance, ball.p[1] * 0.8], cruise: 20 };
  }

  private style(): ReachStyle {
    return this.flair.chance(0.55) ? 'flip' : this.flair.chance(0.4) ? 'jump' : 'ground';
  }

  private actionOf(side: KickoffSide): KickoffCarAction | undefined {
    const state = this.state(side);
    return state.hop ?? (state.boosting ? 'boost' : undefined);
  }

  private separation(side: KickoffSide, ball: BallState, out: V3): { normal: V2; gap: number } {
    const state = this.state(side);
    const car = centerOf(state);
    const normal = unit2([ball.p[0] - car[0], ball.p[1] - car[1]]);
    return { normal, gap: (out[0] - state.v[0]) * normal[0] + (out[1] - state.v[1]) * normal[1] };
  }

  private separate(side: KickoffSide, ball: BallState, out: V3): V3 {
    const { normal, gap } = this.separation(side, ball, out);
    if (gap >= SEPARATION) return out;
    return [out[0] + normal[0] * (SEPARATION - gap), out[1] + normal[1] * (SEPARATION - gap), out[2]];
  }

  private conform(side: KickoffSide, ball: BallState, out: V3): V3 {
    const car = centerOf(this.state(side));
    const normal = unit2([ball.p[0] - car[0], ball.p[1] - car[1]]);
    const impulse: V2 = [out[0] - ball.v[0], out[1] - ball.v[1]];
    const size = Math.sqrt(impulse[0] * impulse[0] + impulse[1] * impulse[1]);
    if (size < 1e-6 || (impulse[0] * normal[0] + impulse[1] * normal[1]) / size >= CONTACT_CONE) return out;
    const sign = normal[0] * impulse[1] - normal[1] * impulse[0] >= 0 ? 1 : -1;
    const angle = Math.acos(CONTACT_CONE) * sign;
    const turned: V2 = [normal[0] * Math.cos(angle) - normal[1] * Math.sin(angle), normal[0] * Math.sin(angle) + normal[1] * Math.cos(angle)];
    return [ball.v[0] + turned[0] * size, ball.v[1] + turned[1] * size, out[2]];
  }

  private touch(side: KickoffSide, out: V3): void {
    const act = this.actionOf(side);
    this.cars[side].hop = cutThrust(this.cars[side].hop, this.t);
    this.lastTouch = { side, t: this.t };
    this.setBall(out);
    this.record(this.t, { touch: side, ...(act ? { act: { [side]: act } } : {}) });
  }

  private released(side: KickoffSide, ball: BallState, out: V3): V3 {
    let next = this.separate(side, ball, out);
    for (let attempt = 0; attempt < 3 && scoresAt(ball.p, next); attempt++) next = this.separate(side, ball, keepOutOfGoals(ball.p, next));
    for (let lift = 10; lift <= 22 && scoresAt(ball.p, next); lift += 4) next = this.separate(side, ball, [next[0] * 0.6, next[1] * 0.6, lift]);
    return offWalls(ball, this.popped(side, ball, this.walled(side, ball, this.unpinched(side, ball, next))));
  }

  private popped(side: KickoffSide, ball: BallState, out: V3): V3 {
    if (this.separation(side, ball, out).gap >= 0) return out;
    const state = this.state(side);
    const away = unit3(add3(unit3(sub3(ball.p, centerOf(state))), [0, 0, 1]));
    return add3(velocity3(state), scale3(unit3(offWalls(ball, away)), PINCH_POP));
  }

  private walled(side: KickoffSide, ball: BallState, out: V3): V3 {
    const car = this.state(side);
    const away: V2 = [ball.p[0] - car.p[0], ball.p[1] - car.p[1]];
    let next = out;
    for (const normal of surfacesAt(ball.p, WALL_CONTACT)) {
      const into = dot3(normal, next);
      if (into <= 0) continue;
      next = sub3(next, scale3(normal, into));
      if (normal[2] !== 0 || car.v[0] * normal[0] + car.v[1] * normal[1] <= 0) continue;
      const tangent: V3 = [-normal[1], normal[0], 0];
      const sign = Math.sign(away[0] * tangent[0] + away[1] * tangent[1] || dot3(tangent, next)) || 1;
      const along = sign * Math.max(Math.abs(dot3(tangent, next)), PINCH_SPEED);
      next = [tangent[0] * along, tangent[1] * along, Math.max(next[2], PINCH_LIFT)];
    }
    return next;
  }

  private unpinched(side: KickoffSide, ball: BallState, out: V3): V3 {
    const rival = other(side);
    if (!visible(this.cars[rival], this.t)) return out;
    const rivalState = this.state(rival);
    const rivalCenter = centerOf(rivalState);
    if (distance3(rivalCenter, ball.p) > CONTACT_DISTANCE + PINCH_MARGIN) return out;
    const own = this.state(side);
    return squeezed(out, clearanceFrom(rivalCenter, velocity3(rivalState), ball), clearanceFrom(centerOf(own), velocity3(own), ball)) ?? out;
  }

  private stray(side: KickoffSide): void {
    const ball = this.ballNow();
    const state = this.state(side);
    this.touch(side, this.released(side, ball, deflect(centerOf(state), velocity3(state), ball)));
  }

  private settle(event: LegEvent): void {
    if (event.kind === 'touch') this.stray(event.side);
    if (event.kind === 'goal') throw new StrayGoal(this.ball.goal!.side);
  }

  private strike(side: KickoffSide, wanted: Intent, others: Partial<Record<KickoffSide, Aim>>, resolve?: (ball: BallState) => V3 | null, ready?: () => number): void {
    let intent = wanted;
    let misses = 0;
    let unreachable = 0;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const landing = this.landingOf(side);
      if (landing !== null) {
        this.settle(this.advance({ until: landing }));
        continue;
      }
      this.refreshBall();
      if (ready) this.position(others, this.ballNow());
      const plan = planReach(this.cars[side], this.state(side), this.t, this.ball, ready ? { ...intent, earliest: ready() } : intent);
      if (!plan && (intent.minHeight !== undefined || (intent.flexible && intent.maxX !== undefined))) {
        intent = { ...intent, minHeight: undefined, maxX: intent.flexible ? undefined : intent.maxX, prefer: 'flip' };
        continue;
      }
      if (!plan && !intent.flexible && ++misses >= SETUP_AFTER) {
        misses = 0;
        this.strike(side, this.setup(side), others);
        continue;
      }
      if (!plan) {
        const ball = this.ballNow();
        const resting = Math.hypot(ball.v[0], ball.v[1], ball.v[2]) < RESTING_SPEED;
        this.park(side, resting && ++unreachable > 1 ? [ball.p[0], ball.p[1]] : [ball.p[0] - Math.sign(ball.p[0]) * REGROUP_GAP, ball.p[1]], CAR.maxSpeed);
        this.position(others, ball);
        this.settle(this.advance({ until: this.t + REGROUP }));
        continue;
      }
      this.cars[side].route = plan.route;
      this.cars[side].hop = plan.hop;
      this.position(others, ballAt(this.ball, plan.t));
      const event = this.advance({ until: plan.t + 0.05 });
      if (event.kind !== 'touch') {
        this.settle(event);
        continue;
      }
      if (event.side !== side || event.t < plan.t - PLANNED_WINDOW) {
        this.stray(event.side);
        continue;
      }
      const ball = this.ballNow();
      const state = this.state(side);
      const out = resolve && pushesAway(intent.outgoing(ball), ball, centerOf(state), velocity3(state)) ? resolve(ball) : null;
      if (resolve && (!out || !pushesAway(out, ball, centerOf(state), velocity3(state)))) {
        this.stray(side);
        continue;
      }
      this.touch(side, out ?? this.released(side, ball, this.conform(side, ball, intent.outgoing(ball))));
      return;
    }
    throw new Stalled(`kickoff v3 : ${side} n’a pas rejoint la balle à ${this.t.toFixed(1)} s`);
  }

  private landingOf(side: KickoffSide): number | null {
    const hop = this.cars[side].hop;
    return hop && hop.land > this.t ? hop.land : null;
  }

  private setup(side: KickoffSide): Intent {
    const dir = attackDirection(side);
    return { outgoing: ball => roll(ball.p, [dir * (L - 22), clamp(ball.p[1] * 0.4, -12, 12)], 1), prefer: 'ground', contactSpeed: 14, flexible: true };
  }

  kickoff(): KickoffSide {
    const { rng, flair, players } = this;
    if (this.keyframes.length) {
      for (const side of SIDES) this.brake(side);
      this.advance({ until: this.t + RESET_PAUSE, ghost: true, scoring: true });
    }
    for (const side of SIDES) this.cars[side] = parkedCar([KICKOFF_SPOT[side], rng.range(-6, 6)], facing(side), this.t);
    this.ball = traceBall(this.t, { p: [0, 0, R], v: [0, 0, 0] }, this.t + BALL_HORIZON);
    this.record(this.t, { cut: true });

    const winner: KickoffSide = rng.chance(kickoffWinChance(players.a.stats, players.b.stats)) ? 'a' : 'b';
    const loser = other(winner);
    const dir = attackDirection(winner);
    this.stats[winner].kickoffsWon += 1;
    const lateral = flair.chance(0.5) ? 1 : -1;
    const landing: V2 = [dir * flair.range(22, 34), lateral * flair.range(6, 16)];
    const apex = flair.range(2.5, 5);
    try {
      this.strike(winner, { outgoing: ball => lob(ball.p, landing, apex), prefer: 'flip', flexible: true }, { [loser]: this.heading([-dir * 4, -lateral * 7], 17) });
    } catch (error) {
      if (this.recover(error, winner).goal) return this.kickoff();
    }
    this.say('kickoff', winner);
    return winner;
  }

  private buildUp(attacker: KickoffSide): void {
    const { rng, flair } = this;
    const dir = attackDirection(attacker);
    const defender = other(attacker);
    const steps = 1 + Math.floor(rng.next() * 2);
    for (let step = 1; step <= steps; step++) {
      const from = this.ballNow().p;
      const progress = step / steps;
      const target: V2 = [from[0] + (dir * rng.range(24, 36) - from[0]) * progress, clamp(from[1] + rng.range(-14, 14), -ARENA.halfWidth + 8, ARENA.halfWidth - 8)];
      const lifted = flair.chance(0.25);
      const apex = flair.range(2, 4.5);
      const intent: Intent = { outgoing: ball => (lifted ? lob(ball.p, target, apex) : roll(ball.p, target, 1)), prefer: lifted ? 'jump' : this.style(), contactSpeed: 16, flexible: true };
      this.strike(attacker, intent, { [defender]: this.shadow(defender, 0.6) });
    }
  }

  private demolition(hunter: KickoffSide): void {
    const victim = other(hunter);
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      this.refreshBall();
      this.position({ [victim]: this.follow(victim, 10) }, this.ballNow());
      const from = this.state(hunter);
      let until = this.t + REGROUP;
      let planned = false;
      for (let ahead = 0.2; ahead <= DEMO_LOOKAHEAD && !planned; ahead += 0.1) {
        const prey = this.state(victim, this.t + ahead);
        const heading = Math.atan2(prey.p[1] - from.p[1], prey.p[0] - from.p[0]);
        const route = fastestRoute(this.t, poseOf(from), from.speed, { p: prey.p, heading }, CAR.maxSpeed, ahead);
        if (route === null || typeof route === 'number') continue;
        const exact = retimed(route, from.speed, ahead, CAR.boostSpeed);
        if (!exact) continue;
        this.cars[hunter].route = exact;
        until = this.t + ahead + 0.1;
        planned = true;
      }
      if (!planned) this.park(hunter, this.state(victim).p, CAR.maxSpeed);
      const event = this.advance({ until, ram: { hunter, victim } });
      if (event.kind !== 'ram') {
        this.settle(event);
        continue;
      }
      this.record(this.t, { act: { [hunter]: 'demo' } });
      this.credit(hunter, 'demo');
      this.say('demo', hunter);
      const spawn: V2 = [-attackDirection(victim) * (L - 6), (this.flair.chance(0.5) ? 1 : -1) * this.flair.range(ARENA.goalHalfWidth + 2, ARENA.goalHalfWidth + 6)];
      this.cars[victim] = { ...parkedCar(spawn, facing(victim), this.t), hiddenUntil: this.t + CAR.respawnDelay };
      return;
    }
    throw new Stalled(`kickoff v3 : démolition manquée à ${this.t.toFixed(1)} s`);
  }

  private clearance(defender: KickoffSide): void {
    const { rng, flair } = this;
    const dir = attackDirection(defender);
    const attacker = other(defender);
    const from = this.ballNow().p;
    const landing: V2 = [clamp(from[0] + dir * rng.range(22, 40), -L + 10, L - 10), rng.range(-24, 24)];
    const apex = flair.range(3, 9);
    this.strike(defender, { outgoing: ball => lob(ball.p, landing, apex), prefer: this.style(), allowAerial: true, flexible: true }, { [attacker]: this.follow(attacker, 9) });
    this.say('clear', defender);
  }

  private shotTarget(attacker: KickoffSide, y: number, height: number): V3 {
    return [attackDirection(attacker) * GOAL_LINE, clamp(y, -MOUTH, MOUTH), R + clamp(height, 0, ARENA.goalHeight - 2 * R - 0.8)];
  }

  private shotIntent(aerial: boolean, aim: V3, pace: number, flexible: boolean): Intent {
    const goalX = Math.sign(aim[0]) * L;
    return {
      allowed: flexible ? undefined : ball => Math.abs(ball.p[1]) - MOUTH <= Math.abs(goalX - ball.p[0]) * SHOT_ANGLE,
      outgoing: ball => drive(ball.p, aim, pace),
      prefer: aerial ? 'aerial' : this.flair.chance(0.6) ? 'flip' : 'jump',
      allowAerial: true,
      minHeight: aerial ? 4.2 : undefined,
      maxX: L - 5,
      flexible,
    };
  }

  private trial(out: V3, keeper: KickoffSide, keeperCar: Car, attacker: KickoffSide): Scene {
    const state = this.state(attacker);
    const cars = { [keeper]: keeperCar, [attacker]: { ...this.cars[attacker], route: brakeRoute(this.t, poseOf(state), state.speed) } } as Record<KickoffSide, Car>;
    return { cars, ball: traceBall(this.t, { p: this.ballNow().p, v: out }, this.t + BALL_HORIZON), lastTouch: { side: attacker, t: this.t } };
  }

  private settledAt(side: KickoffSide): number {
    const car = this.cars[side];
    if (!visible(car, this.t)) return car.hiddenUntil! + KEEPER_RETURN;
    return car.route.t0 + car.route.duration;
  }

  private moved(keeper: KickoffSide, target: V2): Car {
    const state = this.state(keeper);
    return { ...this.cars[keeper], route: parkRoute(this.t, poseOf(state), state.speed, target, CAR.maxSpeed) };
  }

  private stopped(side: KickoffSide): Car {
    const state = this.state(side);
    return { ...this.cars[side], route: brakeRoute(this.t, poseOf(state), state.speed) };
  }

  private goalShot(attacker: KickoffSide, keeper: KickoffSide, ball: BallState, pace: number, height: number): ShotChoice | null {
    const dir = attackDirection(attacker);
    const far = this.state(keeper).p[1] > 0 ? -1 : 1;
    const moves: Car[] = visible(this.cars[keeper], this.t)
      ? [
          this.moved(keeper, [dir * (L - 3), 0]),
          this.stopped(keeper),
          this.moved(keeper, [dir * (L - 4), -far * 12]),
          this.moved(keeper, [dir * (L - 4), far * 12]),
          this.moved(keeper, [ball.p[0] - dir * 6, ball.p[1] * 0.5]),
        ]
      : [this.cars[keeper]];
    const candidates = [this.rng.range(-MOUTH, MOUTH), far * MOUTH * 0.85, -far * MOUTH * 0.85, far * MOUTH, 0];
    const shots = candidates.flatMap(y => [
      drive(ball.p, this.shotTarget(attacker, y, height), pace),
      drive(ball.p, this.shotTarget(attacker, y, ARENA.goalHeight), pace),
      lob(ball.p, [dir * (L + 2), y], CHIP_APEX),
    ]);
    for (const out of shots) {
      for (const keeperCar of moves) {
        const scene = this.trial(out, keeper, keeperCar, attacker);
        if (!scene.ball.goal || scene.ball.goal.t > this.t + SHOT_LOOKAHEAD) continue;
        if (nextEvent(scene, this.t, { until: scene.ball.goal.t + 0.01 }).kind === 'goal') return { out, keeper: keeperCar, clean: true };
      }
    }
    return null;
  }

  private ghostShot(attacker: KickoffSide, keeper: KickoffSide, ball: BallState, pace: number, height: number): ShotChoice {
    const far = this.state(keeper).p[1] > 0 ? -1 : 1;
    const keeperCar = visible(this.cars[keeper], this.t) ? this.moved(keeper, [attackDirection(attacker) * (L - 3), 0]) : this.cars[keeper];
    return { out: drive(ball.p, this.shotTarget(attacker, far * MOUTH, height), pace), keeper: keeperCar, clean: false };
  }

  private saveShot(attacker: KickoffSide, keeper: KickoffSide, ball: BallState, pace: number, height: number): ShotChoice | null {
    const keeperCar = this.cars[keeper];
    for (const speed of [pace, pace * 0.8, pace * 0.6]) {
      let target = centerOf(stateAt(keeperCar, this.t + 0.5));
      let out = drive(ball.p, [target[0], target[1], R + Math.min(height, 1)], speed);
      for (let pass = 0; pass < 3; pass++) {
        const flight = Math.sqrt((target[0] - ball.p[0]) ** 2 + (target[1] - ball.p[1]) ** 2) / Math.max(1, Math.sqrt(out[0] * out[0] + out[1] * out[1]));
        target = centerOf(stateAt(keeperCar, this.t + flight));
        out = drive(ball.p, [target[0], target[1], R + Math.min(height, 1)], speed);
      }
      const event = nextEvent(this.trial(out, keeper, keeperCar, attacker), this.t, { until: this.t + SHOT_LOOKAHEAD });
      if (event.kind === 'touch' && event.side === keeper) return { out, keeper: keeperCar, clean: true };
    }
    return null;
  }

  private shotPlan(attacker: KickoffSide, emptyNet: boolean): ShotPlan {
    const shooter = this.players[attacker].stats;
    const aerial = this.rng.chance(aerialShare(shooter));
    const onTarget = this.rng.chance(onTargetChance(shotQuality(shooter, aerial), aerial, overtimePressure(this.t, this.regulation)));
    return { aerial, result: onTarget && !emptyNet ? 'save' : 'miss' };
  }

  private shoot(attacker: KickoffSide, { aerial, result }: ShotPlan): void {
    const { rng, flair, players } = this;
    const keeper = other(attacker);
    const dir = attackDirection(attacker);
    const quality = shotQuality(players[attacker].stats, aerial);
    const guard = this.guard(keeper);

    if (aerial) {
      const lift = flair.range(10, 12);
      const drift = flair.range(3, 6);
      this.strike(attacker, { outgoing: ball => [ball.v[0] * 0.3 + dir * drift, ball.v[1] * 0.3, lift], prefer: 'ground', contactSpeed: 9, flexible: true }, { [keeper]: guard });
      this.say('aerial', attacker);
    }

    const pace = flair.range(30, 40) + 2 * quality;
    const height = aerial ? rng.range(1, 5) : rng.range(0, 3);
    const aim = this.shotTarget(attacker, 0, height);

    if (result === 'miss') {
      const wide = rng.chance(0.5) ? 1 : -1;
      const target: V3 = [dir * (L - R), wide * rng.range(ARENA.goalHalfWidth + 2, ARENA.goalHalfWidth + 10), R + rng.range(0, 6)];
      this.strike(attacker, this.shotIntent(aerial, target, pace, true), { [keeper]: guard });
      this.say('miss', attacker);
      return;
    }

    this.credit(attacker, 'shot');
    const scores = result === 'goal';
    const landing: V2 = [dir * (L - 18), flair.range(-20, 20)];
    const apex = flair.range(3, 6);
    const deflection: Intent = { outgoing: ball => lob(ball.p, landing, apex), allowAerial: true, flexible: true };
    let choice: ShotChoice | null = null;
    this.strike(attacker, this.shotIntent(aerial, aim, pace, false), { [keeper]: scores ? this.beaten(keeper) : guard }, ball => {
      choice = scores ? this.goalShot(attacker, keeper, ball, pace, height) : this.saveShot(attacker, keeper, ball, pace, height);
      return choice?.out ?? null;
    }, scores ? undefined : () => this.settledAt(keeper));
    this.say('shot', attacker);
    this.brake(attacker);
    const keeperCar = (choice as ShotChoice | null)!.keeper;
    this.cars[keeper] = { ...this.cars[keeper], route: keeperCar.route, hop: keeperCar.hop };

    if (scores) {
      this.finishGoal(attacker, (choice as ShotChoice | null)!.clean);
      return;
    }
    const event = this.advance({ until: this.t + SHOT_LOOKAHEAD });
    if (event.kind !== 'touch' || event.side !== keeper) throw new Stalled(`kickoff v3 : arrêt manqué à ${this.t.toFixed(1)} s`);
    const ball = this.ballNow();
    this.touch(keeper, this.released(keeper, ball, this.conform(keeper, ball, deflection.outgoing(ball))));
    this.credit(keeper, 'save');
    this.say('save', keeper);
  }

  private finishGoal(scorer: KickoffSide, clean: boolean): void {
    const goal = this.ball.goal;
    if (!goal) throw new Stalled(`kickoff v3 : tir cadré sans but à ${this.t.toFixed(1)} s`);
    let event = this.advance({ until: goal.t + 0.01, ghost: !clean });
    while (event.kind === 'respawn') event = this.advance({ until: goal.t + 0.01, ghost: !clean });
    if (event.kind !== 'goal') throw new Stalled(`kickoff v3 : but dévié à ${this.t.toFixed(1)} s`);
    this.celebrate(scorer);
  }

  private celebrate(scorer: KickoffSide): void {
    this.recordGoal(scorer, this.schedule.settle(scorer, this.t, !this.overtimeStarted));
    for (const side of SIDES) this.brake(side);
    this.advance({ until: this.t + CELEBRATION, ghost: true, scoring: true });
  }

  play(attacker: KickoffSide, context: PlayContext): PlayResult {
    try {
      return this.attack(attacker, context);
    } catch (error) {
      return this.recover(error, other(attacker));
    }
  }

  private recover(error: unknown, next: KickoffSide): PlayResult {
    if (error instanceof StrayGoal) {
      this.celebrate(error.scorer);
      return { next: error.scorer, context: OPEN_PLAY, goal: true };
    }
    if (!(error instanceof Stalled)) throw error;
    try {
      this.settle(this.advance({ until: this.t + REGROUP }));
    } catch (inner) {
      return this.recover(inner, next);
    }
    return { next, context: OPEN_PLAY, goal: false };
  }

  private attack(attacker: KickoffSide, context: PlayContext): PlayResult {
    const goal = this.schedule.due(this.t);
    if (goal && goal.side !== attacker) {
      this.clearance(goal.side);
      return { next: goal.side, context: OPEN_PLAY, goal: false };
    }
    if (goal) return this.scripted(attacker, context, goal);

    const { rng, players } = this;
    const defender = other(attacker);
    const atk = players[attacker].stats;
    const def = players[defender].stats;
    this.approach(attacker, context);

    if (!context.emptyNet && rng.chance(defenderDemoChance(def, atk))) {
      this.demolition(defender);
      return { next: defender, context: { ...OPEN_PLAY, emptyNet: true }, goal: false };
    }

    let emptyNet = context.emptyNet;
    if (!emptyNet && rng.chance(attackerDemoChance(atk, def))) {
      this.demolition(attacker);
      emptyNet = true;
    }

    if (rng.chance(interceptionChance(def, atk, context, emptyNet))) {
      this.clearance(defender);
      return { next: defender, context: OPEN_PLAY, goal: false };
    }

    const plan = this.shotPlan(attacker, emptyNet);
    this.shoot(attacker, plan);
    return { next: defender, context: { ...OPEN_PLAY, fromSave: plan.result === 'save' }, goal: false };
  }

  private approach(attacker: KickoffSide, context: PlayContext): void {
    if (!context.emptyNet) {
      this.buildUp(attacker);
      return;
    }
    const from = this.ballNow().p;
    const target: V2 = [from[0] + attackDirection(attacker) * 12, from[1] * 0.6];
    this.strike(attacker, { outgoing: ball => roll(ball.p, target), prefer: 'ground', contactSpeed: 16, flexible: true }, { [other(attacker)]: this.guard(other(attacker)) });
  }

  private scripted(attacker: KickoffSide, context: PlayContext, goal: ScheduledGoal): PlayResult {
    this.approach(attacker, context);
    if (goal.style === 'demo' && !context.emptyNet) this.demolition(attacker);
    this.shoot(attacker, { aerial: goal.style === 'aerienne', result: 'goal' });
    return { next: attacker, context: OPEN_PLAY, goal: true };
  }

  forcedGoal(attacker: KickoffSide): void {
    const scorer = this.schedule.next?.side ?? attacker;
    for (let attempt = 0; attempt < FORCED_TRIES; attempt++) {
      try {
        this.finish(scorer);
        return;
      } catch (error) {
        if (this.recover(error, scorer).goal) return;
      }
    }
    this.celebrate(scorer);
  }

  private finish(attacker: KickoffSide): void {
    const keeper = other(attacker);
    let choice: ShotChoice | null = null;
    this.strike(attacker, this.shotIntent(false, this.shotTarget(attacker, 0, 1), 38, false), { [keeper]: this.beaten(keeper) }, ball => {
      choice = this.goalShot(attacker, keeper, ball, 38, 1) ?? this.ghostShot(attacker, keeper, ball, 38, 1);
      return choice.out;
    });
    this.credit(attacker, 'shot');
    this.brake(attacker);
    const keeperCar = (choice as ShotChoice | null)!.keeper;
    this.cars[keeper] = { ...this.cars[keeper], route: keeperCar.route, hop: keeperCar.hop };
    this.finishGoal(attacker, (choice as ShotChoice | null)!.clean);
  }
}
