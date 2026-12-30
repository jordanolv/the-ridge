import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AscensionRunFinishedEvent } from '../../../shared/ascension/ascension-events';
import { retryingOnce, watchAscensionRecords } from './refuge-records.watcher';

function harness() {
  let listener: ((event: AscensionRunFinishedEvent) => void) | null = null;
  const bus = { on: (_event: string, handler: (event: AscensionRunFinishedEvent) => void) => void (listener = handler) };
  let triggers = 0;
  watchAscensionRecords(bus as never, { trigger: async () => void triggers++ });
  return { emit: (rank: number, improved = true) => listener!({ courseId: 'ridge', userId: 'u1', rank, improved }), triggers: () => triggers };
}

test('un nouveau record dans le top 3 déclenche la mise à jour du panneau', () => {
  const h = harness();
  h.emit(1);
  h.emit(3);
  assert.equal(h.triggers(), 2);
});

test('une course sans record battu d’un membre du top rafraîchit aussi (pseudo changé)', () => {
  const h = harness();
  h.emit(2, false);
  assert.equal(h.triggers(), 1);
});

test('une course hors du top ne touche pas au panneau', () => {
  const h = harness();
  h.emit(4);
  h.emit(42);
  assert.equal(h.triggers(), 0);
});

test('rafraîchissement en échec : une seule nouvelle tentative, puis on attend le prochain record', async () => {
  const results = [false, false, false, true, false];
  let retries = 0;
  const run = retryingOnce(async () => results.shift()!, () => void retries++);
  await run();
  assert.equal(retries, 1);
  await run();
  assert.equal(retries, 1, 'la nouvelle tentative échoue aussi : pas de boucle');
  await run();
  assert.equal(retries, 2, 'un nouvel événement repart avec une tentative');
  await run();
  await run();
  assert.equal(retries, 3);
});
