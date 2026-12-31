import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicEchoMode } from '../refuge.types';
import type { ActionEchoMigrationStore } from './refuge-action-echo.migration';
import { runDailyEchoMigration } from './refuge-daily-echo.migration';

function fakeStore(initialModes: PublicEchoMode[]) {
  const state = {
    modes: [...initialModes],
    marker: null as { modifiedCount: number } | null,
    updateCalls: 0,
    failNextMark: false,
    store: {} as ActionEchoMigrationStore,
  };
  state.store = {
    async isDone() {
      return state.marker !== null;
    },
    async migrateConfigs() {
      state.updateCalls += 1;
      let modified = 0;
      for (let i = 0; i < state.modes.length; i++) {
        if (state.modes[i] === 'milestone_only') {
          state.modes[i] = 'always';
          modified += 1;
        }
      }
      return modified;
    },
    async markDone(modifiedCount) {
      if (state.failNextMark) {
        state.failNextMark = false;
        throw new Error('Mongo write failed');
      }
      state.marker = { modifiedCount };
    },
  };
  return state;
}

test('passe en always les configs Daily restées sur milestone_only sans toucher à off', async () => {
  const fake = fakeStore(['milestone_only', 'off', 'always', 'milestone_only']);
  assert.deepEqual(await runDailyEchoMigration(fake.store), { applied: true, modifiedCount: 2 });
  assert.deepEqual(fake.modes, ['always', 'off', 'always', 'always']);
  assert.deepEqual(fake.marker, { modifiedCount: 2 });
});

test('idempotente : un redémarrage ultérieur respecte un admin qui repasse Daily en milestone_only ou off', async () => {
  const fake = fakeStore(['milestone_only']);
  await runDailyEchoMigration(fake.store);
  fake.modes[0] = 'milestone_only';

  assert.deepEqual(await runDailyEchoMigration(fake.store), { applied: false, modifiedCount: 0 });
  assert.equal(fake.updateCalls, 1);
  assert.deepEqual(fake.modes, ['milestone_only']);
});

test('un échec avant la pose du marqueur laisse la migration Daily rejouer au redémarrage suivant', async () => {
  const fake = fakeStore(['milestone_only']);
  fake.failNextMark = true;
  await assert.rejects(runDailyEchoMigration(fake.store), /Mongo write failed/);
  assert.equal(fake.marker, null);

  assert.deepEqual(await runDailyEchoMigration(fake.store), { applied: true, modifiedCount: 0 });
  assert.deepEqual(fake.marker, { modifiedCount: 0 });
});
