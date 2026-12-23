import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BotClient } from '../../bot/client';
import { gamesMidnightSteps, runMidnightSteps } from './games-midnight.cron';

test('minuit : le salon des jeux est nettoyé avant toute planification des jeux du jour', () => {
  const names = gamesMidnightSteps({} as BotClient).map(step => step.name);
  assert.deepEqual(names, ['Salon des jeux', 'Bingo', 'Énigme', 'Juste Prix', 'Avalanche']);
});

test('les étapes s’enchaînent dans l’ordre, chacune attend la précédente', async () => {
  const order: string[] = [];
  const slow = (name: string, ms: number) => ({
    name,
    run: () => new Promise<void>(resolve => setTimeout(() => (order.push(name), resolve()), ms)),
  });
  await runMidnightSteps([slow('nettoyage', 30), slow('bingo', 1), slow('énigme', 1)], () => {});
  assert.deepEqual(order, ['nettoyage', 'bingo', 'énigme']);
});

test('une étape en échec n’empêche pas les suivantes', async () => {
  const order: string[] = [];
  const errors: string[] = [];
  await runMidnightSteps(
    [
      { name: 'nettoyage', run: async () => { throw new Error('Missing Permissions'); } },
      { name: 'bingo', run: async () => { order.push('bingo'); } },
    ],
    step => errors.push(step),
  );
  assert.deepEqual(order, ['bingo']);
  assert.deepEqual(errors, ['nettoyage']);
});
