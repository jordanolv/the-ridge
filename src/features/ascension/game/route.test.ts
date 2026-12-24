import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAscent, findStrandedStates } from './autopilot';
import { strandedSpots, withoutDeadEnds } from './route';
import { handmadeLevel } from './test-levels';

const trap = () =>
  handmadeLevel(
    [
      { x: 210, y: 100, kind: 'jug', key: 'KeyW' },
      { x: 150, y: 140, kind: 'ice', key: 'KeyS' },
      { x: 230, y: 170, kind: 'jug', key: 'KeyD' },
    ],
    [{ x1: 180, x2: 280, y: 220, relay: -1, summit: true }],
  );

test('une prise sans sortie est une impasse, même si une ascension existe à côté', () => {
  const level = trap();
  assert.ok(findAscent(level), 'l’autopilote trouve le sommet sans voir le piège');
  assert.deepEqual(findStrandedStates(level), ['h1']);
  assert.deepEqual(strandedSpots(level), ['h1'], 'le contrôle du générateur voit la même impasse que le moteur');
});

test('le générateur retire les prises sans sortie et garde les touches des autres', () => {
  const level = trap();
  const cleared = withoutDeadEnds(level);
  assert.deepEqual(cleared.holds.map(hold => [hold.id, hold.x, hold.key]), [
    [0, 210, 'KeyW'],
    [1, 230, 'KeyD'],
  ]);
  assert.deepEqual(findStrandedStates(cleared), []);
  assert.ok(findAscent(cleared));
});
