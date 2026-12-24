import { effectiveStats } from '../rocket-league.rules';
import type { BallPosition, KickoffCarAction, KickoffGameReplay, KickoffGoalStyle, KickoffKeyframe, KickoffSide, Vec2 } from '../rocket-league.types';
import { attackDirection, MatchLog, other, runMatch, type EnginePlayer } from './match-log';
import {
  aerialShare,
  attackerDemoChance,
  defenderDemoChance,
  goalStyle,
  interceptionChance,
  kickoffWinChance,
  OPEN_PLAY,
  onTargetChance,
  overtimePressure,
  REGULATION_SECONDS,
  scoreChance,
  shotQuality,
  type PlayContext,
} from './odds';
import { PhysicsMatch } from './physics/director';
import { GoalSchedule } from './physics/schedule';
import { PHYSICS_ENGINE_VERSION } from './physics/constants';
import { createRng } from '../../../rng';
import { runToEnd, type Stepwise } from '../../../stepwise';

export type { EnginePlayer } from './match-log';
export { REGULATION_SECONDS };

export const ENGINE_VERSION = PHYSICS_ENGINE_VERSION;
const HITBOX_TRAITS_SINCE_VERSION = 2;
export const FIELD = { halfLength: 52, halfWidth: 36, goalHalfWidth: 9 } as const;

type MoveHints = Pick<KickoffKeyframe, 'cut' | 'respawn' | 'touch' | 'act'>;

const acting = (side: KickoffSide, action: KickoffCarAction): Partial<Record<KickoffSide, KickoffCarAction>> => ({ [side]: action });
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

class ScriptedMatch extends MatchLog {
  ball: BallPosition = [0, 0, 0];
  cars: Record<KickoffSide, Vec2> = { a: [-38, 0], b: [38, 0] };

  move(dt: number, ball: BallPosition, a: Vec2, b: Vec2, extra: MoveHints = {}): void {
    this.t = round1(this.t + dt);
    this.ball = [round1(clamp(ball[0], -FIELD.halfLength - 4, FIELD.halfLength + 4)), round1(clamp(ball[1], -FIELD.halfWidth, FIELD.halfWidth)), round1(Math.max(0, ball[2]))];
    this.cars = { a: this.clampCar(a), b: this.clampCar(b) };
    this.keyframes.push({ t: this.t, ball: this.ball, a: this.cars.a, b: this.cars.b, ...extra });
  }

  carsWith(side: KickoffSide, position: Vec2, opponent: Vec2): [Vec2, Vec2] {
    return side === 'a' ? [position, opponent] : [opponent, position];
  }

  private clampCar([x, y]: Vec2): Vec2 {
    return [round1(clamp(x, -FIELD.halfLength + 2, FIELD.halfLength - 2)), round1(clamp(y, -FIELD.halfWidth + 2, FIELD.halfWidth - 2))];
  }

  kickoff(): KickoffSide {
    const { rng, players } = this;
    this.move(0.6, [0, 0, 0], [-38, rng.range(-6, 6)], [38, rng.range(-6, 6)], { cut: true });
    this.move(1.6, [0, 0, 0], [-3, 0], [3, 0], { act: { a: 'boost', b: 'boost' } });
    const winner: KickoffSide = rng.chance(kickoffWinChance(players.a.stats, players.b.stats)) ? 'a' : 'b';
    const dir = attackDirection(winner);
    this.stats[winner].kickoffsWon += 1;
    this.say('kickoff', winner);
    const [a, b] = this.carsWith(winner, [dir * 8, rng.range(-4, 4)], [-dir * 10, rng.range(-8, 8)]);
    this.move(1.2, [dir * 14, rng.range(-12, 12), 2], a, b, { touch: winner, act: acting(winner, 'flip') });
    return winner;
  }

  private buildUp(attacker: KickoffSide): void {
    const { rng } = this;
    const dir = attackDirection(attacker);
    const steps = 1 + Math.floor(rng.next() * 2);
    for (let step = 1; step <= steps; step++) {
      const progress = step / steps;
      const ballX = this.ball[0] + (dir * rng.range(28, 40) - this.ball[0]) * progress;
      const ballY = clamp(this.ball[1] + rng.range(-14, 14), -FIELD.halfWidth + 6, FIELD.halfWidth - 6);
      const goalX = dir * FIELD.halfLength;
      const ball: BallPosition = [ballX, ballY, rng.chance(0.2) ? rng.range(1, 4) : 0];
      const attackerCar: Vec2 = [ballX - dir * rng.range(3, 6), ballY + rng.range(-3, 3)];
      const defenderCar: Vec2 = [ballX + (goalX - ballX) * rng.range(0.45, 0.75), ballY * rng.range(0.2, 0.6)];
      const [a, b] = this.carsWith(attacker, attackerCar, defenderCar);
      const lifted = ball[2] > 0 || this.flair.chance(0.25);
      this.move(rng.range(1.6, 3.2), ball, a, b, { touch: attacker, act: acting(attacker, lifted ? 'jump' : 'boost') });
    }
  }

  private respawnPosition(side: KickoffSide): Vec2 {
    return [-attackDirection(side) * (FIELD.halfLength - 6), this.rng.range(-10, 10)];
  }

  private demolition(hunter: KickoffSide): void {
    const victim = other(hunter);
    const at = this.cars[victim];
    const [a, b] = this.carsWith(hunter, [at[0], at[1]], at);
    this.move(0.8, this.ball, a, b, { act: acting(hunter, 'demo') });
    this.credit(hunter, 'demo');
    this.say('demo', hunter);
    const [ra, rb] = this.carsWith(victim, this.respawnPosition(victim), this.cars[hunter]);
    this.move(0.4, this.ball, ra, rb, { respawn: victim });
  }

  private clearance(defender: KickoffSide): void {
    const { rng } = this;
    const dir = attackDirection(defender);
    this.say('clear', defender);
    const ball: BallPosition = [this.ball[0] + dir * rng.range(18, 34), rng.range(-24, 24), rng.range(0, 5)];
    const [a, b] = this.carsWith(defender, [this.cars[defender][0] + dir * 8, ball[1] * 0.5], [this.cars[other(defender)][0], ball[1] * 0.3]);
    this.move(rng.range(1.4, 2.4), ball, a, b, { touch: defender, act: acting(defender, this.flair.chance(0.5) ? 'flip' : 'jump') });
  }

  private strike(attacker: KickoffSide, aerial: boolean): MoveHints {
    return { touch: attacker, act: acting(attacker, aerial ? 'aerial' : this.flair.chance(0.6) ? 'flip' : 'jump') };
  }

  private shoot(attacker: KickoffSide, context: PlayContext): { result: 'goal' | 'save' | 'miss'; aerial: boolean } {
    const { rng, players } = this;
    const shooter = players[attacker].stats;
    const keeper = players[other(attacker)].stats;
    const dir = attackDirection(attacker);
    const pressure = overtimePressure(this.t, this.regulation);
    const aerial = rng.chance(aerialShare(shooter));
    const quality = shotQuality(shooter, aerial);

    if (aerial) {
      this.move(0.9, [this.ball[0] + dir * 4, this.ball[1], rng.range(8, 16)], ...this.carsWith(attacker, [this.ball[0], this.ball[1]], this.cars[other(attacker)]), { act: acting(attacker, 'aerial') });
      this.say('aerial', attacker);
    }

    if (!rng.chance(onTargetChance(quality, aerial, pressure))) {
      this.say('miss', attacker);
      const wide = rng.chance(0.5) ? 1 : -1;
      this.move(1.1, [dir * (FIELD.halfLength + 2), wide * rng.range(FIELD.goalHalfWidth + 2, FIELD.goalHalfWidth + 10), rng.range(0, 6)], this.cars.a, this.cars.b, this.strike(attacker, aerial));
      return { result: 'miss', aerial };
    }

    this.credit(attacker, 'shot');
    this.say('shot', attacker);
    const scores = rng.chance(scoreChance(shooter, keeper, quality, aerial, context, pressure));
    const target: BallPosition = [dir * (FIELD.halfLength + 2.5), rng.range(-FIELD.goalHalfWidth + 1.5, FIELD.goalHalfWidth - 1.5), aerial ? rng.range(2, 7) : rng.range(0, 4)];

    if (scores) {
      this.move(rng.range(0.7, 1.1), target, this.cars.a, this.cars.b, this.strike(attacker, aerial));
      return { result: 'goal', aerial };
    }

    const keeperSide = other(attacker);
    const savedAt: BallPosition = [dir * (FIELD.halfLength - 4), target[1] * 0.8, target[2]];
    const [a, b] = this.carsWith(keeperSide, [savedAt[0], savedAt[1]], this.cars[attacker]);
    this.move(rng.range(0.6, 0.9), savedAt, a, b, { ...this.strike(attacker, aerial), act: { [attacker]: aerial ? 'aerial' : 'flip', [keeperSide]: savedAt[2] > 5 ? 'aerial' : 'jump' } });
    this.credit(keeperSide, 'save');
    this.say('save', keeperSide);
    this.move(0.9, [dir * (FIELD.halfLength - 18), rng.range(-20, 20), rng.range(2, 6)], this.cars.a, this.cars.b, { touch: keeperSide });
    return { result: 'save', aerial };
  }

  private scoreGoal(scorer: KickoffSide, style: KickoffGoalStyle): void {
    this.recordGoal(scorer, style);
    this.move(3, this.ball, this.cars.a, this.cars.b);
  }

  play(attacker: KickoffSide, context: PlayContext) {
    const { rng, players } = this;
    const defender = other(attacker);
    const atk = players[attacker].stats;
    const def = players[defender].stats;

    if (!context.emptyNet) this.buildUp(attacker);
    else this.move(rng.range(1.2, 2), [this.ball[0] + attackDirection(attacker) * 12, this.ball[1] * 0.6, 0], ...this.carsWith(attacker, [this.ball[0], this.ball[1]], this.cars[defender]), { touch: attacker, act: acting(attacker, 'boost') });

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

    const shotContext = { ...context, emptyNet };
    const shot = this.shoot(attacker, shotContext);
    if (shot.result === 'goal') {
      this.scoreGoal(attacker, goalStyle(shotContext, shot.aerial));
      return { next: attacker, context: OPEN_PLAY, goal: true };
    }
    return { next: defender, context: { ...OPEN_PLAY, fromSave: shot.result === 'save' }, goal: false };
  }

  forcedGoal(attacker: KickoffSide): void {
    const dir = attackDirection(attacker);
    this.move(1, [dir * (FIELD.halfLength + 2.5), 0, 1], this.cars.a, this.cars.b, this.strike(attacker, false));
    this.credit(attacker, 'shot');
    this.scoreGoal(attacker, 'frappe');
  }
}

const FLAIR_SALT = 0x9e3779b9;

function enginePlayers(a: EnginePlayer, b: EnginePlayer, engineVersion: number): Record<KickoffSide, EnginePlayer> {
  const traits = engineVersion >= HITBOX_TRAITS_SINCE_VERSION;
  const withTraits = (player: EnginePlayer) => ({ ...player, stats: traits ? effectiveStats(player.stats, player.car?.body) : player.stats });
  return { a: withTraits(a), b: withTraits(b) };
}

function scriptedGame(seed: number, index: number, players: Record<KickoffSide, EnginePlayer>, gameSeconds: number): KickoffGameReplay {
  return runMatch(new ScriptedMatch(createRng(seed), createRng(seed ^ FLAIR_SALT), players, gameSeconds), index, seed);
}

export function simulateGame(seed: number, index: number, a: EnginePlayer, b: EnginePlayer, engineVersion = ENGINE_VERSION, gameSeconds = REGULATION_SECONDS): KickoffGameReplay {
  const players = enginePlayers(a, b, engineVersion);
  const draw = scriptedGame(seed, index, players, gameSeconds);
  if (engineVersion < PHYSICS_ENGINE_VERSION) return draw;
  const staged = new PhysicsMatch(createRng(seed), createRng(seed ^ FLAIR_SALT), players, new GoalSchedule(draw));
  return runMatch(staged, index, seed, { engine: PHYSICS_ENGINE_VERSION });
}

export function simulateOutcome(
  seed: number,
  index: number,
  a: EnginePlayer,
  b: EnginePlayer,
  engineVersion = ENGINE_VERSION,
  gameSeconds = REGULATION_SECONDS,
): Pick<KickoffGameReplay, 'score' | 'overtime'> {
  const { score, overtime } = scriptedGame(seed, index, enginePlayers(a, b, engineVersion), gameSeconds);
  return { score, overtime };
}

export interface SeriesResult {
  games: KickoffGameReplay[];
  wins: [number, number];
  winner: KickoffSide;
}

export function* playSeries(seed: number, bestOf: number, a: EnginePlayer, b: EnginePlayer, engineVersion = ENGINE_VERSION, gameSeconds = REGULATION_SECONDS): Stepwise<SeriesResult> {
  const needed = Math.ceil(bestOf / 2);
  const wins: [number, number] = [0, 0];
  const games: KickoffGameReplay[] = [];
  while (wins[0] < needed && wins[1] < needed) {
    const game = simulateGame((seed + games.length * 7919) >>> 0, games.length, a, b, engineVersion, gameSeconds);
    games.push(game);
    wins[game.score[0] > game.score[1] ? 0 : 1] += 1;
    yield;
  }
  return { games, wins, winner: wins[0] > wins[1] ? 'a' : 'b' };
}

export function simulateSeries(seed: number, bestOf: number, a: EnginePlayer, b: EnginePlayer, engineVersion = ENGINE_VERSION, gameSeconds = REGULATION_SECONDS): SeriesResult {
  return runToEnd(playSeries(seed, bestOf, a, b, engineVersion, gameSeconds));
}

