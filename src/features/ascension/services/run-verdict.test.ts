import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURRENT_COURSE } from '../game/courses';
import { levelForSeed, minimumRunMs } from '../game/level';
import { CLOCK_TOLERANCE_MS, judgeRunTime, MAX_RUN_MS } from './run-verdict';

const MINIMUM = 20_000;

test('un temps plausible et cohérent avec le serveur est accepté, arrondi à la milliseconde', () => {
  assert.deepEqual(judgeRunTime(95_432.6, 101_000, MINIMUM), { ok: true, timeMs: 95_433 });
});

test('un temps sous le minimum physique de la montagne est refusé', () => {
  assert.deepEqual(judgeRunTime(MINIMUM - 1, 60_000, MINIMUM), { ok: false, reason: 'too-fast' });
});

test('un temps plus long que le temps écoulé depuis le départ est refusé', () => {
  assert.deepEqual(judgeRunTime(60_000, 60_000 - CLOCK_TOLERANCE_MS - 1, MINIMUM), { ok: false, reason: 'clock-mismatch' });
  assert.equal(judgeRunTime(60_000, 60_000 - CLOCK_TOLERANCE_MS, MINIMUM).ok, true);
});

test('le chrono en pause peut rester bien en dessous du temps serveur', () => {
  assert.equal(judgeRunTime(90_000, 10 * 60_000, MINIMUM).ok, true);
});

test('une course interminable est refusée', () => {
  assert.deepEqual(judgeRunTime(MAX_RUN_MS + 1, MAX_RUN_MS + 5_000, MINIMUM), { ok: false, reason: 'too-slow' });
});

test("tout ce qui n'est pas un nombre fini est refusé", () => {
  for (const value of ['90000', null, undefined, NaN, Infinity, {}]) {
    assert.deepEqual(judgeRunTime(value, 100_000, MINIMUM), { ok: false, reason: 'invalid-time' });
  }
});

test('le minimum de la montagne actuelle reste loin sous un temps humain', () => {
  const minimum = minimumRunMs(levelForSeed(CURRENT_COURSE.seed));
  assert.ok(minimum > 10_000 && minimum < 40_000, `minimum ${minimum} ms`);
});
