import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatRunTime, stepsToMs } from './run-time';

test('le chrono officiel compte les pas de simulation, 120 par seconde', () => {
  assert.equal(stepsToMs(0), 0);
  assert.equal(stepsToMs(120), 1000);
  assert.equal(stepsToMs(1), 8);
  assert.equal(stepsToMs(30 * 60 * 120), 30 * 60 * 1000);
});

test('le temps s’affiche en minutes, secondes et centièmes', () => {
  assert.equal(formatRunTime(0), '0:00.00');
  assert.equal(formatRunTime(83_456), '1:23.45');
  assert.equal(formatRunTime(600_000), '10:00.00');
});
