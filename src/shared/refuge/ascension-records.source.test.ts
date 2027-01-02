import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AscensionRecordRepository } from '../../features/ascension/repositories/ascension-record.repository';
import { ascensionRecordsSource } from './ascension-records.source';

test('le classement conserve les skins et affiche Aube pour les anciens identifiants', async t => {
  t.mock.method(AscensionRecordRepository, 'top', async () =>
    ['iron-man', 'astronaute', 'givre', 'inconnu', undefined].map((characterId, i) => ({ characterId, userId: String(i), displayName: 'Alex', bestMs: 1000 + i })),
  );
  const [course] = await ascensionRecordsSource(5);
  assert.deepEqual(course.top.map(line => [line.characterId, line.characterName]), [
    ['iron-man', 'Iron Man'],
    ['astronaute', 'Astronaute'],
    ['aube', 'Aube'],
    ['aube', 'Aube'],
    ['aube', 'Aube'],
  ]);
});
