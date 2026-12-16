import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueScheduleSlot, nextScheduleSlot, scheduleSlotStart } from './sync-slots.rules';

const at = (iso: string) => new Date(iso);

function slotsSeenOver(dayStartIso: string, hours: number, stepS: number): string[] {
  const seen: string[] = [];
  const start = at(dayStartIso).getTime();
  for (let t = start; t < start + hours * 3600_000; t += stepS * 1000) {
    const slot = dueScheduleSlot(new Date(t));
    if (slot && !seen.includes(slot)) seen.push(slot);
  }
  return seen;
}

test('un créneau n est ouvert que pendant la demi-heure qui suit 9 h 30, 15 h 30 et 21 h 30 à Paris', () => {
  assert.equal(dueScheduleSlot(at('2026-12-16T08:29:59Z')), null);
  assert.equal(dueScheduleSlot(at('2026-12-16T08:30:00Z')), '2026-12-16T09:30');
  assert.equal(dueScheduleSlot(at('2026-12-16T08:59:59Z')), '2026-12-16T09:30');
  assert.equal(dueScheduleSlot(at('2026-12-16T09:00:00Z')), null);
  assert.equal(dueScheduleSlot(at('2026-12-16T14:30:30Z')), '2026-12-16T15:30');
  assert.equal(dueScheduleSlot(at('2026-12-16T20:30:30Z')), '2026-12-16T21:30');
  assert.equal(dueScheduleSlot(at('2026-12-16T21:00:00Z')), null);
});

test('aucun créneau la nuit ni entre deux horaires', () => {
  assert.deepEqual(slotsSeenOver('2026-12-16T21:00:00Z', 11.5, 60), []);
  assert.deepEqual(slotsSeenOver('2026-12-16T09:00:00Z', 5.5, 60), []);
});

test('trois créneaux par jour, ni plus ni moins, y compris les jours de changement d heure', () => {
  assert.deepEqual(slotsSeenOver('2026-12-15T23:00:00Z', 24, 60), ['2026-12-16T09:30', '2026-12-16T15:30', '2026-12-16T21:30']);
  assert.deepEqual(slotsSeenOver('2026-03-28T23:00:00Z', 23, 60), ['2026-03-29T09:30', '2026-03-29T15:30', '2026-03-29T21:30']);
  assert.deepEqual(slotsSeenOver('2026-10-24T22:00:00Z', 25, 60), ['2026-10-25T09:30', '2026-10-25T15:30', '2026-10-25T21:30']);
});

test('changement d heure : les créneaux restent à l heure de Paris', () => {
  assert.equal(scheduleSlotStart('2026-03-28T09:30').toISOString(), '2026-03-28T08:30:00.000Z');
  assert.equal(scheduleSlotStart('2026-03-29T09:30').toISOString(), '2026-03-29T07:30:00.000Z');
  assert.equal(scheduleSlotStart('2026-10-25T21:30').toISOString(), '2026-10-25T20:30:00.000Z');
  assert.equal(dueScheduleSlot(at('2026-03-29T07:30:30Z')), '2026-03-29T09:30');
  assert.equal(dueScheduleSlot(at('2026-03-29T08:30:30Z')), null);
});

test('les clés de créneau se trient dans l ordre chronologique', () => {
  const keys = slotsSeenOver('2026-12-31T00:00:00Z', 48, 600);
  assert.deepEqual([...keys].sort(), keys);
  assert.deepEqual(keys.slice(2, 4), ['2026-12-31T21:30', '2027-01-01T09:30']);
});

test('prochaine synchro affichée au dashboard', () => {
  assert.equal(nextScheduleSlot(at('2026-12-16T08:00:00Z')).toISOString(), '2026-12-16T08:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-12-16T08:30:00Z')).toISOString(), '2026-12-16T14:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-12-16T22:00:00Z')).toISOString(), '2026-12-17T08:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-03-28T21:00:00Z')).toISOString(), '2026-03-29T07:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-03-28T22:30:00Z')).toISOString(), '2026-03-29T07:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-10-24T21:30:00Z')).toISOString(), '2026-10-25T08:30:00.000Z');
  assert.equal(nextScheduleSlot(at('2026-12-31T22:30:00Z')).toISOString(), '2027-01-01T08:30:00.000Z');
});
