import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectPersistentMessageIds } from './persistent-messages';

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
