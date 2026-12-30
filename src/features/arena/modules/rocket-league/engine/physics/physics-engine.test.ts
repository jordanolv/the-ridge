import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES } from '../../rocket-league.rules';
import type { KickoffGameReplay, KickoffKeyframe, KickoffSide } from '../../rocket-league.types';
import { simulateGame, simulateOutcome } from '../match-engine';
import type { EnginePlayer } from '../match-log';
import { motionAt, prepareMotion } from '../motion';
import { drift, onSurface, type BallState } from './ball';
import { ARENA, BALL, CAR, PHYSICS_ENGINE_VERSION, TOUCH_DISTANCE } from './constants';
import { SIDES } from './timeline';
import { add3, distance3, length3, sub3, type V3 } from './vector';

const GAMES = 240;
const RENDERED_GAMES = 16;
const SHOWN_GAMES = 48;
const POSITION_TOLERANCE = 0.1;
const VELOCITY_TOLERANCE = 0.15;
const SURFACE_TOLERANCE = 0.02;
const POSITION_QUANTUM = 0.01;
const SPEED_QUANTUM = 0.1;
const RENDER_STEP = 1 / 60;
const EXACT_SCORES = 0.85;

const GAME_SECONDS = [300, 150] as const;

const duels = new Map<KickoffGameReplay, Record<'home' | 'away', EnginePlayer>>();
const replays: KickoffGameReplay[] = Array.from({ length: GAMES }, (_, game) => {
  const home = ARCHETYPES[game % ARCHETYPES.length];
  const away = ARCHETYPES[Math.floor(game / ARCHETYPES.length) % ARCHETYPES.length];
  const players = { home: { name: home.id, stats: home.stats }, away: { name: away.id, stats: away.stats } };
  const gameSeconds = GAME_SECONDS[game % GAME_SECONDS.length];
  const replay = simulateGame(Math.imul(game + 1, 2654435761) >>> 0, game % 5, players.home, players.away, PHYSICS_ENGINE_VERSION, gameSeconds);
  duels.set(replay, players);
  return replay;
});

const ballOf = (frame: KickoffKeyframe): BallState => ({ p: [frame.ball[0], frame.ball[1], frame.ball[2] + BALL.radius], v: frame.bv ?? [0, 0, 0] });
const carCenter = (frame: KickoffKeyframe, side: KickoffSide): V3 => [frame[side][0], frame[side][1], (frame.kin?.[side][2] ?? 0) + CAR.centerHeight];
const nearSurface = (p: V3) =>
  ([[0, 0, 0], [POSITION_QUANTUM, 0, 0], [-POSITION_QUANTUM, 0, 0], [0, POSITION_QUANTUM, 0], [0, -POSITION_QUANTUM, 0]] as V3[]).some(offset => onSurface(add3(p, offset), SURFACE_TOLERANCE));
const where = (replay: KickoffGameReplay, frame: KickoffKeyframe) => `graine ${replay.seed}, t=${frame.t.toFixed(3)} s`;

function* intervals() {
  for (const replay of replays) {
    for (let index = 1; index < replay.keyframes.length; index++) {
      const frame = replay.keyframes[index];
      if (!frame.cut) yield { replay, before: replay.keyframes[index - 1], frame };
    }
  }
}

test('v3 : chaque image clé porte la vitesse de la balle et la cinématique des voitures', () => {
  for (const replay of replays) {
    assert.equal(replay.engine, PHYSICS_ENGINE_VERSION);
    for (const frame of replay.keyframes) assert.ok(frame.bv && frame.kin, where(replay, frame));
  }
});

test('v3 : entre deux images clés, la balle suit la gravité ou le roulement, sans élan venu de nulle part', () => {
  let checked = 0;
  for (const { replay, before, frame } of intervals()) {
    const expected = drift(ballOf(before), frame.t - before.t);
    const actual = ballOf(frame);
    assert.ok(distance3(expected.p, actual.p) <= POSITION_TOLERANCE, `${where(replay, frame)} : balle en ${actual.p} au lieu de ${expected.p}`);
    checked++;
  }
  assert.ok(checked > GAMES * 500);
});

test('v3 : sur des centaines de manches, la balle ne change de vitesse qu’au contact d’une voiture ou en rebondissant', () => {
  const reasons = { touch: 0, bounce: 0 };
  for (const { replay, before, frame } of intervals()) {
    const expected = drift(ballOf(before), frame.t - before.t);
    const actual = ballOf(frame);
    if (length3(sub3(actual.v, expected.v)) <= VELOCITY_TOLERANCE) continue;
    const toucher = frame.touch ? distance3(carCenter(frame, frame.touch), actual.p) : Infinity;
    if (toucher <= TOUCH_DISTANCE) reasons.touch++;
    else if (nearSurface(actual.p)) reasons.bounce++;
    else assert.fail(`${where(replay, frame)} : vitesse ${expected.v} → ${actual.v} sans contact (voiture la plus proche à ${toucher.toFixed(2)})`);
  }
  assert.ok(reasons.touch > GAMES * 50 && reasons.bounce > GAMES * 10, JSON.stringify(reasons));
});

test('v3 : chaque touche a lieu voiture contre balle, à portée de la hitbox', () => {
  for (const replay of replays) {
    for (const frame of replay.keyframes) {
      if (!frame.touch) continue;
      const gap = distance3(carCenter(frame, frame.touch), ballOf(frame).p);
      assert.ok(gap <= TOUCH_DISTANCE, `${where(replay, frame)} : touche à ${gap.toFixed(2)}`);
    }
  }
});

test('v3 : voitures et balle restent dans l’arène, les voitures sous leur vitesse maximale', () => {
  const limit = (x: number, y: number) => Math.abs(x) <= CAR.limit[0] + POSITION_QUANTUM && Math.abs(y) <= CAR.limit[1] + POSITION_QUANTUM && Math.abs(x) + Math.abs(y) <= CAR.cornerLimit * Math.SQRT2 + 2 * POSITION_QUANTUM;
  for (const replay of replays) {
    for (const frame of replay.keyframes) {
      for (const side of ['a', 'b'] as const) {
        const [vx, vy, z = 0] = frame.kin![side];
        assert.ok(limit(frame[side][0], frame[side][1]), `${where(replay, frame)} : voiture ${side} hors de l’arène`);
        assert.ok(Math.hypot(vx, vy) <= CAR.maxSpeed + SPEED_QUANTUM && z >= 0 && z < ARENA.ceiling, `${where(replay, frame)} : voiture ${side}`);
      }
      assert.ok(Math.abs(frame.ball[1]) <= ARENA.halfWidth && frame.ball[2] <= ARENA.ceiling && Math.abs(frame.ball[0]) <= ARENA.halfLength + ARENA.goalDepth);
    }
  }
});

test('v3 : le replay affiché suit la trajectoire physique de la balle', () => {
  for (const replay of replays.slice(0, RENDERED_GAMES)) {
    const prepared = prepareMotion(replay);
    const { keyframes } = replay;
    let index = 0;
    for (let t = 0; t < replay.duration; t += RENDER_STEP) {
      while (index + 1 < keyframes.length && keyframes[index + 1].t <= t) index++;
      const next = keyframes[index + 1];
      if (!next || next.cut) continue;
      const expected = drift(ballOf(keyframes[index]), t - keyframes[index].t).p;
      const shown = motionAt(prepared, t).ball;
      const gap = distance3(expected, [shown[0], shown[1], shown[2] + BALL.radius]);
      assert.ok(gap <= POSITION_TOLERANCE, `graine ${replay.seed}, t=${t.toFixed(3)} s : balle affichée à ${gap.toFixed(3)} de sa trajectoire`);
    }
  }
});

test('v3 : à chaque touche affichée, la voiture est au contact de la balle', () => {
  for (const replay of replays.slice(0, RENDERED_GAMES)) {
    const prepared = prepareMotion(replay);
    for (const frame of replay.keyframes) {
      if (!frame.touch) continue;
      const shown = motionAt(prepared, frame.t);
      const car = shown.cars[frame.touch];
      const gap = distance3([car.x, car.y, car.z + CAR.centerHeight], [shown.ball[0], shown.ball[1], shown.ball[2] + BALL.radius]);
      assert.ok(car.visible && gap <= TOUCH_DISTANCE, `graine ${replay.seed}, t=${frame.t.toFixed(3)} s : voiture à ${gap.toFixed(2)}`);
    }
  }
});

test('v3 : à l’écran, la balle ne traverse jamais une voiture', () => {
  for (const replay of replays.slice(0, SHOWN_GAMES)) {
    const prepared = prepareMotion(replay);
    for (let t = 0; t < replay.duration; t += RENDER_STEP) {
      const shown = motionAt(prepared, t);
      if (!shown.ballVisible) continue;
      const ball: V3 = [shown.ball[0], shown.ball[1], shown.ball[2] + BALL.radius];
      for (const side of SIDES) {
        const car = shown.cars[side];
        if (!car.visible) continue;
        const gap = distance3([car.x, car.y, car.z + CAR.centerHeight], ball);
        assert.ok(gap >= CAR.contactGap, `graine ${replay.seed}, t=${t.toFixed(3)} s : balle à ${gap.toFixed(2)} de la voiture ${side}`);
      }
    }
  }
});

test('v3 : chaque manche garde le vainqueur, l’écart et la prolongation du tirage v2', () => {
  let exact = 0;
  for (const replay of replays) {
    const { home, away } = duels.get(replay)!;
    const draw = simulateOutcome(replay.seed, replay.index, home, away, PHYSICS_ENGINE_VERSION, replay.regulation);
    const score = `graine ${replay.seed} : ${replay.score.join('-')} au lieu de ${draw.score.join('-')}`;
    assert.equal(replay.score[0] - replay.score[1], draw.score[0] - draw.score[1], score);
    assert.equal(replay.overtime, draw.overtime, score);
    if (replay.score[0] === draw.score[0] && replay.score[1] === draw.score[1]) exact++;
  }
  assert.ok(exact >= replays.length * EXACT_SCORES, `${exact} scores exacts sur ${replays.length}`);
});
