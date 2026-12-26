import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants.ts';
import { CameraRig, CHASE, TRANSITION_SECONDS, type RigCar, type RigInput } from './camera-rig.ts';

const STEP = 1 / 60;

const car = (overrides: Partial<RigCar> = {}): RigCar => ({ x: -10, y: 4, z: 0, heading: 0, visible: true, ...overrides });

const input = (overrides: Partial<RigInput> = {}): RigInput => {
  const focusCar = overrides.focusCar ?? car();
  return {
    ball: [12, -6, 0],
    ballVisible: true,
    cars: [focusCar, { x: 30, y: 0, z: 0, visible: true }],
    goal: null,
    slow: 0,
    mode: 'broadcast',
    focus: 'a',
    focusCar,
    ...overrides,
  };
};

const run = (rig: CameraRig, frame: RigInput, seconds: number) => {
  let shot = rig.frame(frame, STEP);
  for (let i = 1; i < seconds / STEP; i++) shot = rig.frame(frame, STEP);
  return shot;
};

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('la retransmission reste en tribune, côté touche', () => {
  const shot = run(new CameraRig(ARENA), input(), 2);
  assert.equal(shot.mode, 'broadcast');
  assert.ok(shot.position[2] > ARENA.halfWidth, `caméra hors du terrain (${shot.position[2]})`);
});

test('la Ballcam se place derrière la voiture suivie, dans l’axe du ballon, et le regarde', () => {
  const frame = input({ mode: 'ball' });
  const shot = run(new CameraRig(ARENA), frame, 2);
  const focus = frame.focusCar;
  const toBall = [frame.ball[0] - focus.x, frame.ball[1] - focus.y];
  const toCamera = [shot.position[0] - focus.x, shot.position[2] - focus.y];
  assert.ok(toBall[0] * toCamera[0] + toBall[1] * toCamera[1] < 0, 'la caméra est du côté opposé au ballon');
  assert.ok(Math.abs(Math.hypot(toCamera[0], toCamera[1]) - CHASE.ballDistance) < 0.5);
  assert.ok(distance(shot.target, [frame.ball[0], frame.ball[2] + 1.5, frame.ball[1]]) < 0.5, 'la caméra vise le ballon');
  assert.equal(shot.fov, CHASE.fov);
});

test('la Carcam suit le cap de la voiture et regarde devant elle', () => {
  const focusCar = car({ heading: Math.PI / 2 });
  const shot = run(new CameraRig(ARENA), input({ mode: 'car', focusCar }), 2);
  assert.ok(Math.abs(shot.position[0] - focusCar.x) < 0.5, 'derrière la voiture, sur son axe');
  assert.ok(Math.abs(shot.position[2] - (focusCar.y - CHASE.carDistance)) < 0.5);
  assert.ok(shot.target[2] > focusCar.y + CHASE.carLookAhead - 0.5, 'regarde vers l’avant');
});

test('changer de caméra ou de joueur suivi fait un fondu, sans coupe sèche', () => {
  const rig = new CameraRig(ARENA);
  const wide = run(rig, input(), 2);
  const first = rig.frame(input({ mode: 'car' }), STEP);
  assert.equal(first.blending, true);
  assert.equal(first.cut, false);
  assert.ok(distance(first.position, wide.position) < 2, 'la première image reste près du plan précédent');
  let shot = first;
  let previous = first.position;
  let biggest = 0;
  for (let t = 0; t < TRANSITION_SECONDS + 0.1; t += STEP) {
    shot = rig.frame(input({ mode: 'car' }), STEP);
    biggest = Math.max(biggest, distance(previous, shot.position));
    previous = shot.position;
  }
  assert.equal(shot.blending, false, 'le fondu se termine');
  assert.ok(biggest < 6, `trajectoire continue (${biggest.toFixed(2)} par image)`);

  const other = rig.frame(input({ mode: 'car', focus: 'b', focusCar: car({ x: 30, y: 0, heading: Math.PI }) }), STEP);
  assert.equal(other.blending, true, 'changer de joueur suivi fait aussi un fondu');
});

test('voiture suivie démolie : la caméra attend sur place puis coupe à la réapparition', () => {
  const rig = new CameraRig(ARENA);
  const before = run(rig, input({ mode: 'car' }), 1);
  const hidden = run(rig, input({ mode: 'car', focusCar: car({ x: 40, y: -20, visible: false }) }), 0.5);
  assert.ok(distance(before.position, hidden.position) < 0.5, 'la caméra ne part pas pendant la démolition');
  const respawned = rig.frame(input({ mode: 'car', focusCar: car({ x: -45, y: 0, heading: 0 }) }), STEP);
  assert.equal(respawned.cut, true, 'coupe nette au respawn');
  assert.ok(Math.abs(respawned.position[0] - (-45 - CHASE.carDistance)) < 0.5);
});

test('les caméras embarquées restent entre les murs latéraux et au-dessus du sol', () => {
  const rig = new CameraRig(ARENA);
  const nearWall = car({ x: 0, y: ARENA.halfWidth - 2, heading: -Math.PI / 2 });
  for (const mode of ['ball', 'car'] as const) {
    const shot = run(rig, input({ mode, focusCar: nearWall, ball: [0, -20, 0] }), 1);
    assert.ok(Math.abs(shot.position[2]) <= ARENA.halfWidth - CHASE.wallMargin + 1e-9, `${mode} : ${shot.position[2]}`);
    assert.ok(shot.position[1] >= 1.2);
  }
});
