import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DebouncedTask } from './debounced-task';

function manualSleep() {
  const waits: { ms: number; release: () => void }[] = [];
  const sleep = (ms: number) => new Promise<void>(release => waits.push({ ms, release }));
  return { waits, sleep, releaseAll: () => waits.splice(0).forEach(wait => wait.release()) };
}

test('une rafale de déclenchements ne lance la tâche qu’une fois, après le délai', async () => {
  const clock = manualSleep();
  let runs = 0;
  const task = new DebouncedTask(async () => void runs++, 30_000, assert.fail, clock.sleep);
  const done = [task.trigger(), task.trigger(), task.trigger()];
  assert.equal(clock.waits.length, 1);
  assert.equal(clock.waits[0].ms, 30_000);
  assert.equal(runs, 0);
  clock.releaseAll();
  await Promise.all(done);
  assert.equal(runs, 1);
});

test('un déclenchement après l’exécution ouvre une nouvelle fenêtre', async () => {
  const clock = manualSleep();
  let runs = 0;
  const task = new DebouncedTask(async () => void runs++, 10, assert.fail, clock.sleep);
  const first = task.trigger();
  clock.releaseAll();
  await first;
  const second = task.trigger();
  assert.equal(clock.waits.length, 1);
  clock.releaseAll();
  await second;
  assert.equal(runs, 2);
});

test('une erreur de la tâche est remise à onError et ne bloque pas la suivante', async () => {
  const clock = manualSleep();
  const errors: unknown[] = [];
  let fail = true;
  let runs = 0;
  const task = new DebouncedTask(
    async () => {
      runs++;
      if (fail) throw new Error('boom');
    },
    10,
    error => errors.push(error),
    clock.sleep,
  );
  const first = task.trigger();
  clock.releaseAll();
  await first;
  assert.equal((errors[0] as Error).message, 'boom');
  fail = false;
  const second = task.trigger();
  clock.releaseAll();
  await second;
  assert.equal(runs, 2);
  assert.equal(errors.length, 1);
});
