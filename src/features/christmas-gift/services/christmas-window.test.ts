import assert from 'node:assert/strict';
import { test } from 'node:test';
import { christmasWindow } from './christmas-window';

const phaseAt = (iso: string) => christmasWindow(new Date(iso)).phase;

test('fenêtre stricte du 25 décembre, heure de Paris', () => {
  assert.equal(phaseAt('2026-12-24T22:59:59.999Z'), 'before', '24/12 23:59:59 Paris');
  assert.equal(phaseAt('2026-12-24T23:00:00.000Z'), 'open', '25/12 00:00:00 Paris');
  assert.equal(phaseAt('2026-12-25T22:59:59.999Z'), 'open', '25/12 23:59:59 Paris');
  assert.equal(phaseAt('2026-12-25T23:00:00.000Z'), 'ended', '26/12 00:00:00 Paris');
});

test('bornes exposées et année de Paris', () => {
  const window = christmasWindow(new Date('2026-12-21T12:00:00Z'));
  assert.equal(window.year, 2026);
  assert.equal(window.opensAt.toISOString(), '2026-12-24T23:00:00.000Z');
  assert.equal(window.closesAt.toISOString(), '2026-12-25T23:00:00.000Z');

  const newYear = christmasWindow(new Date('2026-12-31T23:30:00Z'));
  assert.equal(newYear.year, 2027);
  assert.equal(newYear.phase, 'before');
});
