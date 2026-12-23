import { effectiveStats } from '../kickoff.rules';
import type {
  BallPosition,
  KickoffCarAction,
  KickoffCarBody,
  KickoffEvent,
  KickoffGameReplay,
  KickoffGameStats,
  KickoffGoalStyle,
  KickoffKeyframe,
  KickoffSide,
  KickoffStats,
  Vec2,
} from '../kickoff.types';
import { commentary, endCommentary, goalCommentary } from './commentary';
import { createRng, type Rng } from './rng';

export const ENGINE_VERSION = 2;
const HITBOX_TRAITS_SINCE_VERSION = 2;
export const FIELD = { halfLength: 52, halfWidth: 36, goalHalfWidth: 9 } as const;
export const REGULATION_SECONDS = 300;
const FORCED_FINISH_SECONDS = REGULATION_SECONDS * 3;

const POINTS = { goal: 100, save: 50, shot: 20, demo: 25 } as const;

export interface EnginePlayer {
  name: string;
  stats: KickoffStats;
  car?: { body: KickoffCarBody };
}

type MoveHints = Pick<KickoffKeyframe, 'cut' | 'respawn' | 'touch' | 'act'>;

const acting = (side: KickoffSide, action: KickoffCarAction): Partial<Record<KickoffSide, KickoffCarAction>> => ({ [side]: action });

interface PlayContext {
  fromKickoff: boolean;
  fromSave: boolean;
  emptyNet: boolean;
}

const OPEN_PLAY: PlayContext = { fromKickoff: false, fromSave: false, emptyNet: false };

const other = (side: KickoffSide): KickoffSide => (side === 'a' ? 'b' : 'a');
const attackDirection = (side: KickoffSide) => (side === 'a' ? 1 : -1);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const level = (value: number) => (Math.sqrt(value) - Math.sqrt(6)) * 1.3;
const round1 = (value: number) => Math.round(value * 10) / 10;

const emptyStats = (): KickoffGameStats => ({ goals: 0, shots: 0, saves: 0, demos: 0, kickoffsWon: 0, score: 0 });

class GameRecorder {
  t = 0;
  readonly score: [number, number] = [0, 0];
  readonly keyframes: KickoffKeyframe[] = [];
  readonly events: KickoffEvent[] = [];
  readonly stats: Record<KickoffSide, KickoffGameStats> = { a: emptyStats(), b: emptyStats() };
  ball: BallPosition = [0, 0, 0];
  cars: Record<KickoffSide, Vec2> = { a: [-38, 0], b: [38, 0] };

  constructor(
    readonly rng: Rng,
    readonly flair: Rng,
    readonly players: Record<KickoffSide, EnginePlayer>,
  ) {}

  get overtime(): boolean {
    return this.t >= REGULATION_SECONDS;
  }

  move(dt: number, ball: BallPosition, a: Vec2, b: Vec2, extra: MoveHints = {}): void {
    this.t = round1(this.t + dt);
    this.ball = [round1(clamp(ball[0], -FIELD.halfLength - 4, FIELD.halfLength + 4)), round1(clamp(ball[1], -FIELD.halfWidth, FIELD.halfWidth)), round1(Math.max(0, ball[2]))];
    this.cars = { a: this.clampCar(a), b: this.clampCar(b) };
    this.keyframes.push({ t: this.t, ball: this.ball, a: this.cars.a, b: this.cars.b, ...extra });
  }

  carsWith(side: KickoffSide, position: Vec2, opponent: Vec2): [Vec2, Vec2] {
    return side === 'a' ? [position, opponent] : [opponent, position];
  }

  say(kind: Parameters<typeof commentary>[0], side: KickoffSide): void {
    const text = commentary(kind, this.rng, this.players[side].name, this.players[other(side)].name);
    this.events.push({ t: this.t, kind, side, text });
  }

  credit(side: KickoffSide, stat: keyof typeof POINTS): void {
    const key = stat === 'goal' ? 'goals' : stat === 'save' ? 'saves' : stat === 'shot' ? 'shots' : 'demos';
    this.stats[side][key] += 1;
    this.stats[side].score += POINTS[stat];
  }

  private clampCar([x, y]: Vec2): Vec2 {
    return [round1(clamp(x, -FIELD.halfLength + 2, FIELD.halfLength - 2)), round1(clamp(y, -FIELD.halfWidth + 2, FIELD.halfWidth - 2))];
  }
}

function kickoff(game: GameRecorder): KickoffSide {
  const { rng, players } = game;
  game.move(0.6, [0, 0, 0], [-38, rng.range(-6, 6)], [38, rng.range(-6, 6)], { cut: true });
  game.move(1.6, [0, 0, 0], [-3, 0], [3, 0], { act: { a: 'boost', b: 'boost' } });
  const edge = level(players.a.stats.speed) - level(players.b.stats.speed);
  const winner: KickoffSide = rng.chance(clamp(0.5 + 0.28 * edge, 0.15, 0.85)) ? 'a' : 'b';
  const dir = attackDirection(winner);
  game.stats[winner].kickoffsWon += 1;
  game.say('kickoff', winner);
  const [a, b] = game.carsWith(winner, [dir * 8, rng.range(-4, 4)], [-dir * 10, rng.range(-8, 8)]);
  game.move(1.2, [dir * 14, rng.range(-12, 12), 2], a, b, { touch: winner, act: acting(winner, 'flip') });
  return winner;
}

function buildUp(game: GameRecorder, attacker: KickoffSide): void {
  const { rng } = game;
  const dir = attackDirection(attacker);
  const steps = 1 + Math.floor(rng.next() * 2);
  for (let step = 1; step <= steps; step++) {
    const progress = step / steps;
    const ballX = game.ball[0] + (dir * rng.range(28, 40) - game.ball[0]) * progress;
    const ballY = clamp(game.ball[1] + rng.range(-14, 14), -FIELD.halfWidth + 6, FIELD.halfWidth - 6);
    const goalX = dir * FIELD.halfLength;
    const ball: BallPosition = [ballX, ballY, rng.chance(0.2) ? rng.range(1, 4) : 0];
    const attackerCar: Vec2 = [ballX - dir * rng.range(3, 6), ballY + rng.range(-3, 3)];
    const defenderCar: Vec2 = [ballX + (goalX - ballX) * rng.range(0.45, 0.75), ballY * rng.range(0.2, 0.6)];
    const [a, b] = game.carsWith(attacker, attackerCar, defenderCar);
    const lifted = ball[2] > 0 || game.flair.chance(0.25);
    game.move(rng.range(1.6, 3.2), ball, a, b, { touch: attacker, act: acting(attacker, lifted ? 'jump' : 'boost') });
  }
}

function respawnPosition(side: KickoffSide, rng: Rng): Vec2 {
  return [-attackDirection(side) * (FIELD.halfLength - 6), rng.range(-10, 10)];
}

function demolition(game: GameRecorder, hunter: KickoffSide): void {
  const victim = other(hunter);
  const at = game.cars[victim];
  const [a, b] = game.carsWith(hunter, [at[0], at[1]], at);
  game.move(0.8, game.ball, a, b, { act: acting(hunter, 'demo') });
  game.credit(hunter, 'demo');
  game.say('demo', hunter);
  const [ra, rb] = game.carsWith(victim, respawnPosition(victim, game.rng), game.cars[hunter]);
  game.move(0.4, game.ball, ra, rb, { respawn: victim });
}

function clearance(game: GameRecorder, defender: KickoffSide): void {
  const { rng } = game;
  const dir = attackDirection(defender);
  game.say('clear', defender);
  const ball: BallPosition = [game.ball[0] + dir * rng.range(18, 34), rng.range(-24, 24), rng.range(0, 5)];
  const [a, b] = game.carsWith(defender, [game.cars[defender][0] + dir * 8, ball[1] * 0.5], [game.cars[other(defender)][0], ball[1] * 0.3]);
  game.move(rng.range(1.4, 2.4), ball, a, b, { touch: defender, act: acting(defender, game.flair.chance(0.5) ? 'flip' : 'jump') });
}

function strike(game: GameRecorder, attacker: KickoffSide, aerial: boolean): MoveHints {
  return { touch: attacker, act: acting(attacker, aerial ? 'aerial' : game.flair.chance(0.6) ? 'flip' : 'jump') };
}

function goalStyle(context: PlayContext, aerial: boolean): KickoffGoalStyle {
  if (context.emptyNet) return 'demo';
  if (context.fromSave) return 'contre';
  if (context.fromKickoff) return 'rush';
  return aerial ? 'aerienne' : 'frappe';
}

interface ShotOutcome {
  result: 'goal' | 'save' | 'miss';
  aerial: boolean;
}

function shoot(game: GameRecorder, attacker: KickoffSide, context: PlayContext): ShotOutcome {
  const { rng, players } = game;
  const shooter = players[attacker].stats;
  const keeper = players[other(attacker)].stats;
  const dir = attackDirection(attacker);
  const pressure = game.overtime ? Math.min(0.35, (game.t - REGULATION_SECONDS) / 600) : 0;
  const aerialShare = shooter.aerial / (shooter.aerial + shooter.shooting);
  const aerial = rng.chance(aerialShare * 0.8);
  const quality = level(aerial ? shooter.aerial : shooter.shooting);

  if (aerial) {
    game.move(0.9, [game.ball[0] + dir * 4, game.ball[1], rng.range(8, 16)], ...game.carsWith(attacker, [game.ball[0], game.ball[1]], game.cars[other(attacker)]), { act: acting(attacker, 'aerial') });
    game.say('aerial', attacker);
  }

  const onTarget = clamp(0.56 + 0.08 * quality - (aerial ? 0.03 : 0) + pressure, 0.3, 0.9);
  if (!rng.chance(onTarget)) {
    game.say('miss', attacker);
    const wide = rng.chance(0.5) ? 1 : -1;
    game.move(1.1, [dir * (FIELD.halfLength + 2), wide * rng.range(FIELD.goalHalfWidth + 2, FIELD.goalHalfWidth + 10), rng.range(0, 6)], game.cars.a, game.cars.b, strike(game, attacker, aerial));
    return { result: 'miss', aerial };
  }

  game.credit(attacker, 'shot');
  game.say('shot', attacker);
  const base = context.emptyNet ? 0.86 : 0.3 + 0.1 * quality - 0.09 * level(keeper.defense);
  const bonus = (aerial ? 0.09 : 0) + (context.fromSave ? 0.04 : 0) + (context.fromKickoff ? 0.03 + 0.06 * level(shooter.speed) : 0);
  const scores = rng.chance(clamp(base + bonus + pressure, 0.08, 0.92));
  const target: BallPosition = [dir * (FIELD.halfLength + 2.5), rng.range(-FIELD.goalHalfWidth + 1.5, FIELD.goalHalfWidth - 1.5), aerial ? rng.range(2, 7) : rng.range(0, 4)];

  if (scores) {
    game.move(rng.range(0.7, 1.1), target, game.cars.a, game.cars.b, strike(game, attacker, aerial));
    return { result: 'goal', aerial };
  }

  const keeperSide = other(attacker);
  const savedAt: BallPosition = [dir * (FIELD.halfLength - 4), target[1] * 0.8, target[2]];
  const [a, b] = game.carsWith(keeperSide, [savedAt[0], savedAt[1]], game.cars[attacker]);
  game.move(rng.range(0.6, 0.9), savedAt, a, b, { ...strike(game, attacker, aerial), act: { [attacker]: aerial ? 'aerial' : 'flip', [keeperSide]: savedAt[2] > 5 ? 'aerial' : 'jump' } });
  game.credit(keeperSide, 'save');
  game.say('save', keeperSide);
  game.move(0.9, [dir * (FIELD.halfLength - 18), rng.range(-20, 20), rng.range(2, 6)], game.cars.a, game.cars.b, { touch: keeperSide });
  return { result: 'save', aerial };
}

function scoreGoal(game: GameRecorder, scorer: KickoffSide, style: KickoffGoalStyle): void {
  game.score[scorer === 'a' ? 0 : 1] += 1;
  game.credit(scorer, 'goal');
  game.events.push({
    t: game.t,
    kind: 'goal',
    side: scorer,
    style,
    score: [game.score[0], game.score[1]],
    text: goalCommentary(game.rng, game.players[scorer].name, style, game.overtime),
  });
  game.move(3, game.ball, game.cars.a, game.cars.b);
}

type PlayResult = { next: KickoffSide; context: PlayContext; goal: boolean };

function play(game: GameRecorder, attacker: KickoffSide, context: PlayContext): PlayResult {
  const { rng, players } = game;
  const defender = other(attacker);
  const atk = players[attacker].stats;
  const def = players[defender].stats;

  if (!context.emptyNet) buildUp(game, attacker);
  else game.move(rng.range(1.2, 2), [game.ball[0] + attackDirection(attacker) * 12, game.ball[1] * 0.6, 0], ...game.carsWith(attacker, [game.ball[0], game.ball[1]], game.cars[defender]), { touch: attacker, act: acting(attacker, 'boost') });

  if (!context.emptyNet && rng.chance(clamp(0.07 + 0.055 * level(def.demo) - 0.05 * level(atk.speed), 0.02, 0.24))) {
    demolition(game, defender);
    return { next: defender, context: { ...OPEN_PLAY, emptyNet: true }, goal: false };
  }

  let emptyNet = context.emptyNet;
  if (!emptyNet && rng.chance(clamp(0.05 + 0.055 * level(atk.demo) - 0.04 * level(def.speed), 0.01, 0.22))) {
    demolition(game, attacker);
    emptyNet = true;
  }

  const interception = 0.38 + 0.08 * level(def.defense) - 0.05 * level(atk.speed) - (context.fromKickoff ? 0.1 : 0) - (emptyNet ? 0.3 : 0);
  if (rng.chance(clamp(interception, 0.06, 0.62))) {
    clearance(game, defender);
    return { next: defender, context: OPEN_PLAY, goal: false };
  }

  const shotContext = { ...context, emptyNet };
  const shot = shoot(game, attacker, shotContext);
  if (shot.result === 'goal') {
    scoreGoal(game, attacker, goalStyle(shotContext, shot.aerial));
    return { next: attacker, context: OPEN_PLAY, goal: true };
  }
  return { next: defender, context: { ...OPEN_PLAY, fromSave: shot.result === 'save' }, goal: false };
}

function forcedGoal(game: GameRecorder, attacker: KickoffSide): void {
  const dir = attackDirection(attacker);
  game.move(1, [dir * (FIELD.halfLength + 2.5), 0, 1], game.cars.a, game.cars.b, strike(game, attacker, false));
  game.credit(attacker, 'shot');
  scoreGoal(game, attacker, 'frappe');
}

export function simulateGame(seed: number, index: number, a: EnginePlayer, b: EnginePlayer, engineVersion = ENGINE_VERSION): KickoffGameReplay {
  const traits = engineVersion >= HITBOX_TRAITS_SINCE_VERSION;
  const withTraits = (player: EnginePlayer) => ({ ...player, stats: traits ? effectiveStats(player.stats, player.car?.body) : player.stats });
  const players = { a: withTraits(a), b: withTraits(b) };
  const game = new GameRecorder(createRng(seed), createRng(seed ^ 0x9e3779b9), players);
  let overtimeAnnounced = false;
  let attacker = kickoff(game);
  let context: PlayContext = { ...OPEN_PLAY, fromKickoff: true };

  while (true) {
    const tied = game.score[0] === game.score[1];
    if (game.t >= REGULATION_SECONDS && !tied) break;
    if (game.t >= REGULATION_SECONDS && !overtimeAnnounced) {
      overtimeAnnounced = true;
      game.events.push({ t: game.t, kind: 'overtime', text: commentary('overtime', game.rng, '', '') });
    }
    if (game.t >= FORCED_FINISH_SECONDS) {
      forcedGoal(game, attacker);
      break;
    }

    const result = play(game, attacker, context);
    if (result.goal) {
      if (overtimeAnnounced || (game.overtime && game.score[0] !== game.score[1])) break;
      attacker = kickoff(game);
      context = { ...OPEN_PLAY, fromKickoff: true };
    } else {
      attacker = result.next;
      context = result.context;
    }
  }

  const score: [number, number] = [game.score[0], game.score[1]];
  const winner: KickoffSide = score[0] > score[1] ? 'a' : 'b';
  game.events.push({ t: game.t, kind: 'end', side: winner, score, text: endCommentary(game.players[winner].name, score, overtimeAnnounced) });

  return {
    index,
    seed,
    duration: game.t,
    regulation: REGULATION_SECONDS,
    overtime: overtimeAnnounced,
    score,
    keyframes: game.keyframes,
    events: game.events,
    stats: game.stats,
  };
}

export interface SeriesResult {
  games: KickoffGameReplay[];
  wins: [number, number];
  winner: KickoffSide;
}

export function simulateSeries(seed: number, bestOf: number, a: EnginePlayer, b: EnginePlayer, engineVersion = ENGINE_VERSION): SeriesResult {
  const needed = Math.ceil(bestOf / 2);
  const wins: [number, number] = [0, 0];
  const games: KickoffGameReplay[] = [];
  while (wins[0] < needed && wins[1] < needed) {
    const game = simulateGame((seed + games.length * 7919) >>> 0, games.length, a, b, engineVersion);
    games.push(game);
    wins[game.score[0] > game.score[1] ? 0 : 1] += 1;
  }
  return { games, wins, winner: wins[0] > wins[1] ? 'a' : 'b' };
}
