import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MotionEffect } from '../../../../../../../src/features/arena/modules/rocket-league/engine/motion';
import { activeRespawns, demolitions, type PoseAt } from './demolitions.ts';

const demo: MotionEffect = { kind: 'demo', t: 10, side: 'a', at: [5, 2, 0] };
const touch: MotionEffect = { kind: 'touch', t: 9, side: 'b', at: [0, 0, 0] };

const timeline: PoseAt = (side, t) => {
  if (side === 'a') return { x: 0, y: 0, z: 0, visible: true };
  if (t < 10.05) return { x: 5, y: 2, z: 0, visible: true };
  if (t < 12) return { x: 5, y: 2, z: 0, visible: false };
  return { x: -40, y: 0, z: 0, visible: true };
};

test('une démolition vise l’adversaire de l’auteur et repère sa réapparition', () => {
  const [demolition, ...rest] = demolitions([touch, demo], 300, timeline);
  assert.equal(rest.length, 0, 'seules les démos comptent');
  assert.equal(demolition.victim, 'b');
  assert.deepEqual(demolition.at, [5, 2, 0]);
  assert.ok(demolition.respawn);
  assert.ok(demolition.respawn.t >= 12 && demolition.respawn.t < 12 + 1 / 30 + 1e-9);
  assert.deepEqual(demolition.respawn.at, [-40, 0, 0]);
});

test('sans réapparition avant la fin du replay, pas de respawn', () => {
  const [demolition] = demolitions([demo], 11, timeline);
  assert.equal(demolition.respawn, null);
});

test('l’effet de réapparition ne dure que sa vie, à partir du respawn', () => {
  const list = demolitions([demo], 300, timeline);
  const respawn = list[0].respawn!;
  assert.deepEqual(activeRespawns(list, respawn.t - 0.01, 0.8), []);
  const shown = activeRespawns(list, respawn.t + 0.3, 0.8);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].victim, 'b');
  assert.ok(Math.abs(shown[0].age - 0.3) < 1e-9);
  assert.deepEqual(activeRespawns(list, respawn.t + 0.81, 0.8), []);
});
