import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextParisMondayUTC, parisWeekKey } from './week-key';
import { toParisDayYMD } from './day-split';

test('nextParisMondayUTC renvoie toujours le lundi suivant à minuit heure de Paris', () => {
  const wednesday = new Date('2026-12-16T15:30:00Z');
  const nextFromWed = nextParisMondayUTC(wednesday);
  assert.equal(toParisDayYMD(nextFromWed), '2026-12-21');
  assert.equal(nextFromWed.toISOString(), '2026-12-20T23:00:00.000Z');

  const mondayMorning = new Date('2026-12-21T08:00:00Z');
  const nextFromMon = nextParisMondayUTC(mondayMorning);
  assert.equal(toParisDayYMD(nextFromMon), '2026-12-28');
  assert.notEqual(parisWeekKey(mondayMorning), parisWeekKey(nextFromMon));

  const sundayNightParis = new Date('2026-12-20T22:30:00Z');
  const nextFromSun = nextParisMondayUTC(sundayNightParis);
  assert.equal(toParisDayYMD(nextFromSun), '2026-12-21');
});

test('nextParisMondayUTC gère le passage à l’heure d’été (CEST)', () => {
  const summerDay = new Date('2026-07-08T10:00:00Z');
  const nextMonday = nextParisMondayUTC(summerDay);
  assert.equal(toParisDayYMD(nextMonday), '2026-07-13');
  assert.equal(nextMonday.toISOString(), '2026-07-12T22:00:00.000Z');
});
