import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES } from '../rocket-league.rules';
import { FIELD, simulateGame, type EnginePlayer } from './match-engine';
import { motionAt, playbackRate, prepareMotion } from './motion';

const player = (id: string): EnginePlayer => ({ name: id, stats: ARCHETYPES.find(archetype => archetype.id === id)!.stats });
const game = (seed: number) => simulateGame(seed, 0, player('voltigeur'), player('demolisseur'));

function sample(seed: number, step = 0.05) {
  const replay = game(seed);
  const prepared = prepareMotion(replay);
  const frames = [];
  for (let t = 0; t <= replay.duration; t += step) frames.push({ t, frame: motionAt(prepared, t) });
  return { replay, prepared, frames };
}

test('les poses 3D sont les mêmes pour tous : deux préparations du même replay donnent les mêmes images', () => {
  const first = sample(5).frames;
  const second = sample(5).frames;
  assert.deepEqual(second, first);
});

test('voitures et balle restent dans l’arène, les voitures au-dessus du sol', () => {
  for (let seed = 0; seed < 12; seed++) {
    for (const { t, frame } of sample(seed, 0.1).frames) {
      for (const car of Object.values(frame.cars)) {
        assert.ok(Math.abs(car.x) <= FIELD.halfLength && Math.abs(car.y) <= FIELD.halfWidth, `graine ${seed}, t=${t.toFixed(1)} : ${car.x}, ${car.y}`);
        assert.ok(car.z >= 0 && car.z < 20 && Number.isFinite(car.heading) && Number.isFinite(car.pitch));
      }
      assert.ok(frame.ball[2] >= 0 && frame.ball[2] < 25);
    }
  }
});

test('les positions des images clés sont respectées', () => {
  const { replay, prepared } = sample(9);
  for (const key of replay.keyframes.slice(1, -1)) {
    const frame = motionAt(prepared, key.t);
    assert.ok(Math.abs(frame.ball[0] - key.ball[0]) < 0.01 && Math.abs(frame.ball[1] - key.ball[1]) < 0.01);
  }
});

test('un vol aérien fait décoller la voiture, un saut la ramène au sol', () => {
  let flew = false;
  let jumped = false;
  for (let seed = 0; seed < 30 && !(flew && jumped); seed++) {
    for (const { frame } of sample(seed, 0.05).frames) {
      for (const car of Object.values(frame.cars)) {
        if (car.action === 'aerial' && car.z > 4) flew = true;
        if (car.action === 'jump' && car.z > 0.5) jumped = true;
      }
    }
  }
  assert.ok(flew && jumped);
});

test('la balle disparaît dans le but et revient au kickoff suivant', () => {
  const { replay, prepared } = sample(3);
  const goal = replay.events.find(event => event.kind === 'goal')!;
  assert.equal(motionAt(prepared, goal.t - 0.2).ballVisible, true);
  assert.equal(motionAt(prepared, goal.t + 1).ballVisible, false);
  const reset = replay.keyframes.find(frame => frame.cut && frame.t > goal.t);
  if (reset) assert.equal(motionAt(prepared, reset.t + 0.1).ballVisible, true);
});

test('une démolition fait disparaître la victime puis la fait réapparaître', () => {
  let checked = 0;
  for (let seed = 1; seed < 200 && checked < 3; seed++) {
    const replay = simulateGame(seed, 0, player('demolisseur'), player('demolisseur'));
    const demos = replay.events.filter(event => event.kind === 'demo' && event.side);
    if (demos.length === 0) continue;
    const prepared = prepareMotion(replay);
    for (const demo of demos) {
      const victim = demo.side === 'a' ? 'b' : 'a';
      assert.equal(motionAt(prepared, demo.t - 0.1).cars[victim].visible, true);
      assert.equal(motionAt(prepared, demo.t + 0.2).cars[victim].visible, false);
      let back = false;
      for (let t = demo.t; t < Math.min(replay.duration, demo.t + 8) && !back; t += 0.05) back = motionAt(prepared, t).cars[victim].visible && t > demo.t + 0.2;
      assert.ok(back || demo.t + 8 > replay.duration, `la victime revient après la démo de ${demo.t} s`);
    }
    checked++;
  }
  assert.ok(checked > 0, 'au moins un replay avec démolition');
});

test('le ralenti encadre chaque but et la lecture reprend à vitesse normale', () => {
  const { replay, prepared } = sample(3);
  const goal = replay.events.find(event => event.kind === 'goal')!;
  assert.ok(playbackRate(prepared, goal.t) < 0.4);
  assert.equal(playbackRate(prepared, goal.t + 3), 1);
  assert.ok(prepared.effects.some(effect => effect.kind === 'goal' && effect.t === goal.t && effect.side === goal.side));
});

test('un replay de la première version, sans gestes, en reçoit des déduits', () => {
  const replay = simulateGame(11, 0, player('voltigeur'), player('demolisseur'), 1);
  const legacy = { ...replay, keyframes: replay.keyframes.map(({ t, ball, a, b, cut, respawn }) => ({ t, ball, a, b, ...(cut ? { cut } : {}), ...(respawn ? { respawn } : {}) })) };
  const prepared = prepareMotion(legacy);
  assert.ok(prepared.keyframes.some(frame => frame.touch));
  assert.ok(prepared.keyframes.some(frame => frame.act));
});
