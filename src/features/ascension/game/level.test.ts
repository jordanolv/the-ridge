import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAscent, findStrandedStates } from './autopilot';
import { REACH } from './constants';
import { COURSES } from './courses';
import { generateLevel, levelFor } from './level';
import { replayRun } from './replay';
import { strandedSpots } from './route';
import { windAt } from './wind';

test('une graine donne toujours la même voie', () => {
  const course = COURSES[0];
  assert.deepEqual(generateLevel(course.seed, course.shape), generateLevel(course.seed, course.shape));
  assert.notDeepEqual(generateLevel(course.seed + 1, course.shape).holds, generateLevel(course.seed, course.shape).holds);
});

for (const course of COURSES) {
  test(`${course.name} : prises triées, paliers dans l’ordre, sommet en haut`, () => {
    const level = levelFor(course);
    level.holds.forEach((hold, i) => {
      assert.equal(hold.id, i);
      if (i > 0) assert.ok(hold.y >= level.holds[i - 1].y);
      assert.ok(hold.x > 0 && hold.x < level.width);
    });
    assert.deepEqual(level.zones.map(zone => zone.id), ['forest', 'rock', 'ice', 'summit']);
    assert.equal(level.summit.y, level.height);
    assert.ok(level.holds.every(hold => hold.y < level.height));
    assert.ok(level.relays >= 4, 'des relais jalonnent la voie');
    for (const kind of ['chimney', 'overhang', 'crack', 'gap'] as const) assert.ok(level.features.some(f => f.kind === kind), `au moins un passage ${kind}`);
  });

  test(`${course.name} : la voie se grimpe de bout en bout avec le vrai moteur`, () => {
    const level = levelFor(course);
    const runs = findAscent(level);
    assert.ok(runs, 'une suite d’entrées mène au sommet');
    const replay = replayRun(level, runs);
    assert.equal(replay.reachedSummit, true);
    assert.ok(replay.steps / 120 > 20, 'une ascension prend du temps');
  });

  test(`${course.name} : aucune prise ni vire atteignable n’est une impasse (parcours en largeur du vrai moteur)`, () => {
    const level = levelFor(course);
    assert.deepEqual(findStrandedStates(level), []);
    assert.deepEqual(strandedSpots(level), []);
  });
}

test('les écarts à franchir en jeté sont hors de portée du bras', () => {
  const level = levelFor(COURSES[1]);
  const gaps = level.features.filter(f => f.kind === 'gap');
  assert.ok(gaps.length > 0);
  for (const gap of gaps) assert.ok(gap.y2 - gap.y1 > REACH.radius);
});

test('les rafales ne dépendent que de la graine et du moment', () => {
  const level = levelFor(COURSES[2]);
  const sample = Array.from({ length: 4000 }, (_, step) => windAt(level, step * 7));
  assert.deepEqual(sample, Array.from({ length: 4000 }, (_, step) => windAt(level, step * 7)));
  assert.ok(sample.some(state => state.gust !== 0));
  assert.ok(sample.some(state => state.warning !== 0));
});
