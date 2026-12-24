import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AscensionRecordImprovedEvent } from '../../../shared/ascension/ascension-events';
import { watchAscensionRecords } from './refuge-records.watcher';

function harness() {
  let listener: ((event: AscensionRecordImprovedEvent) => void) | null = null;
  const bus = { on: (_event: string, handler: (event: AscensionRecordImprovedEvent) => void) => void (listener = handler) };
  let triggers = 0;
  watchAscensionRecords(bus as never, { trigger: async () => void triggers++ });
  return { emit: (rank: number) => listener!({ courseId: 'ridge', userId: 'u1', rank }), triggers: () => triggers };
}

test('un nouveau record dans le top 3 déclenche la mise à jour du panneau', () => {
  const h = harness();
  h.emit(1);
  h.emit(3);
  assert.equal(h.triggers(), 2);
});

test('un record personnel hors du top ne touche pas au panneau', () => {
  const h = harness();
  h.emit(4);
  h.emit(42);
  assert.equal(h.triggers(), 0);
});
