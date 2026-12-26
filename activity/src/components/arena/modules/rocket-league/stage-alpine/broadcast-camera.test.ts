import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants.ts';
import { BroadcastDirector, FOV_RANGE, smoothDamp, type ShotInput } from './broadcast-camera.ts';

const play = (ball: [number, number, number], overrides: Partial<ShotInput> = {}): ShotInput => ({
  ball,
  ballVisible: true,
  cars: [
    { x: ball[0] - 6, y: ball[1], z: 0, visible: true },
    { x: ball[0] + 20, y: -ball[1], z: 0, visible: true },
  ],
  goal: null,
  slow: 0,
  ...overrides,
});

function settle(fps: number, seconds: number) {
  const state = { value: 0, velocity: 0 };
  const values: number[] = [];
  for (let i = 0; i < fps * seconds; i++) values.push(smoothDamp(state, 10, 0.5, 1 / fps));
  return { final: state.value, peak: Math.max(...values) };
}

test('l’amortissement rejoint la cible sans la dépasser, à 30 comme à 60 images/s', () => {
  const at60 = settle(60, 2);
  const at30 = settle(30, 2);
  assert.ok(at60.peak <= 10 + 1e-9, 'pas de dépassement');
  assert.ok(at60.final > 9.9, `converge (${at60.final})`);
  assert.ok(Math.abs(at60.final - at30.final) < 0.1, `même trajectoire quel que soit le débit (${at60.final} / ${at30.final})`);
});

test('en jeu, la caméra reste en tribune au-dessus du bord de touche et garde un cadrage borné', () => {
  const director = new BroadcastDirector(ARENA);
  for (let i = 0; i < 600; i++) {
    const t = i / 60;
    const ball: [number, number, number] = [Math.sin(t * 0.7) * 50, Math.cos(t * 1.1) * 34, Math.abs(Math.sin(t * 2)) * 18];
    const shot = director.frame(play(ball), 1 / 60);
    assert.equal(shot.phase, 'play');
    assert.ok(shot.position[2] > ARENA.halfWidth + 10, 'derrière la ligne de touche');
    assert.ok(shot.position[1] > 20, 'au-dessus du terrain');
    assert.ok(shot.fov >= FOV_RANGE[0] && shot.fov <= FOV_RANGE[1]);
  }
});

test('un but coupe sur la caméra du but marqué, puis recoupe au retour du ballon', () => {
  const director = new BroadcastDirector(ARENA);
  assert.equal(director.frame(play([30, 0, 2]), 1 / 60).cut, true, 'le premier plan est un plan de coupe');
  assert.equal(director.frame(play([31, 0, 2]), 1 / 60).cut, false);

  const goal = director.frame(play([53, 0, 2], { goal: { side: 'a', age: 0 } }), 1 / 60);
  assert.equal(goal.phase, 'goal');
  assert.equal(goal.cut, true);
  assert.ok(goal.target[0] > ARENA.halfLength - 6, 'regarde le but de droite, marqué par A');
  assert.ok(goal.shake > 0);

  const hidden = director.frame(play([53, 0, 2], { goal: null, ballVisible: false }), 1 / 60);
  assert.equal(hidden.phase, 'goal', 'reste sur le but tant que le ballon n’est pas remis en jeu');
  assert.equal(hidden.cut, false);

  const kickoff = director.frame(play([0, 0, 0]), 1 / 60);
  assert.equal(kickoff.phase, 'play');
  assert.equal(kickoff.cut, true);
});

test('le but de B se filme côté gauche', () => {
  const director = new BroadcastDirector(ARENA);
  const shot = director.frame(play([-53, 0, 2], { goal: { side: 'b', age: 1 } }), 1 / 60);
  assert.ok(shot.target[0] < -ARENA.halfLength + 6);
});
