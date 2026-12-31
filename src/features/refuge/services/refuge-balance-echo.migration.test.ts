import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicEchoMode } from '../refuge.types';
import { runBalanceEchoMigration, type BalanceEchoMigrationStore } from './refuge-balance-echo.migration';

function fakeStore(initialModes: PublicEchoMode[]): {
  store: BalanceEchoMigrationStore;
  modes: PublicEchoMode[];
  marker: { modifiedCount: number } | null;
  updateCalls: number;
  failNextMark: boolean;
} {
  const state = {
    modes: [...initialModes],
    marker: null as { modifiedCount: number } | null,
    updateCalls: 0,
    failNextMark: false,
    store: {} as BalanceEchoMigrationStore,
  };
  state.store = {
    async isDone() {
      return state.marker !== null;
    },
    async enableBalanceEchoOnOffConfigs() {
      state.updateCalls += 1;
      let modified = 0;
      for (let i = 0; i < state.modes.length; i++) {
        if (state.modes[i] === 'off') {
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

test('active une seule fois l écho Solde sur les configs encore en off et préserve les autres modes', async () => {
  const fake = fakeStore(['off', 'milestone_only', 'always', 'off']);
  assert.deepEqual(await runBalanceEchoMigration(fake.store), { applied: true, modifiedCount: 2 });
  assert.deepEqual(fake.modes, ['always', 'milestone_only', 'always', 'always']);
  assert.deepEqual(fake.marker, { modifiedCount: 2 });
});

test('idempotente : un redémarrage ultérieur respecte un admin qui recoupe l écho Solde', async () => {
  const fake = fakeStore(['off']);
  await runBalanceEchoMigration(fake.store);
  fake.modes[0] = 'off';

  assert.deepEqual(await runBalanceEchoMigration(fake.store), { applied: false, modifiedCount: 0 });
  assert.equal(fake.updateCalls, 1);
  assert.deepEqual(fake.modes, ['off']);
});

test('un échec avant la pose du marqueur laisse la migration rejouer au redémarrage suivant', async () => {
  const fake = fakeStore(['off']);
  fake.failNextMark = true;
  await assert.rejects(runBalanceEchoMigration(fake.store), /Mongo write failed/);
  assert.equal(fake.marker, null);

  assert.deepEqual(await runBalanceEchoMigration(fake.store), { applied: true, modifiedCount: 0 });
  assert.deepEqual(fake.marker, { modifiedCount: 0 });
});
