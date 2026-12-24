import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectPersistentMessageIds, withPersistentMessagesLock } from './persistent-messages';

test('rassemble les messages permanents de toutes les sources, sans vides ni doublons', async () => {
  const asked: string[] = [];
  const ids = await collectPersistentMessageIds(
    {
      refugePanel: async guildId => (asked.push(guildId), ['refuge']),
      bingo: async () => ['board', undefined],
      quiz: async () => [null, 'board'],
    },
    'guild1',
  );
  assert.deepEqual(ids.sort(), ['board', 'refuge']);
  assert.deepEqual(asked, ['guild1']);
});

test('une source illisible fait échouer la collecte au lieu de l’ignorer', async () => {
  await assert.rejects(
    collectPersistentMessageIds({ refugePanel: async () => { throw new Error('base indisponible'); }, bingo: async () => ['board'] }, 'guild1'),
    /base indisponible/,
  );
});

test('publication et nettoyage ne s’entrelacent jamais, même quand l’un échoue', async () => {
  const steps: string[] = [];
  const task = (name: string, fail = false) =>
    withPersistentMessagesLock(async () => {
      steps.push(`${name}:début`);
      await new Promise(resolve => setImmediate(resolve));
      steps.push(`${name}:fin`);
      if (fail) throw new Error(name);
    });
  await Promise.allSettled([task('récap', true), task('nettoyage')]);
  assert.deepEqual(steps, ['récap:début', 'récap:fin', 'nettoyage:début', 'nettoyage:fin']);
});
