import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicEchoMode } from '../refuge.types';
import type { ActionEchoMigrationStore } from './refuge-action-echo.migration';
import { runRlTournamentsEchoMigration } from './refuge-rl-tournaments-echo.migration';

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

test('active une seule fois l’écho Tournois RL sur les configs encore en off et préserve les autres modes', async () => {
  const fake = fakeStore(['off', 'milestone_only', 'always', 'off']);
  assert.deepEqual(await runRlTournamentsEchoMigration(fake.store), { applied: true, modifiedCount: 2 });
  assert.deepEqual(fake.modes, ['always', 'milestone_only', 'always', 'always']);
  assert.deepEqual(fake.marker, { modifiedCount: 2 });
});

test('idempotente : un redémarrage ultérieur respecte un admin qui recoupe l’écho Tournois RL', async () => {
  const fake = fakeStore(['off']);
  await runRlTournamentsEchoMigration(fake.store);
  fake.modes[0] = 'off';

  assert.deepEqual(await runRlTournamentsEchoMigration(fake.store), { applied: false, modifiedCount: 0 });
  assert.equal(fake.updateCalls, 1);
  assert.deepEqual(fake.modes, ['off']);
});

test('un échec avant la pose du marqueur laisse la migration Tournois RL rejouer au redémarrage suivant', async () => {
  const fake = fakeStore(['off']);
  fake.failNextMark = true;
  await assert.rejects(runRlTournamentsEchoMigration(fake.store), /Mongo write failed/);
  assert.equal(fake.marker, null);

  assert.deepEqual(await runRlTournamentsEchoMigration(fake.store), { applied: true, modifiedCount: 0 });
  assert.deepEqual(fake.marker, { modifiedCount: 0 });
});
