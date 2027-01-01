import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AscensionRecordRepository } from '../../features/ascension/repositories/ascension-record.repository';
import { ascensionRecordsSource } from './ascension-records.source';

test('le personnage du chrono détermine à la fois le nom et le buste', async t => {
  t.mock.method(AscensionRecordRepository, 'top', async () =>
    ['iron-man', 'givre', 'inconnu', undefined].map((characterId, i) => ({ characterId, userId: String(i), displayName: 'Alex', bestMs: 1000 + i })),
  );
  const [course] = await ascensionRecordsSource(4);
  assert.deepEqual(course.top.map(line => [line.characterId, line.characterName]), [
    ['iron-man', 'Iron Man'],
    ['givre', 'Givre'],
    ['aube', 'Aube'],
    ['aube', 'Aube'],
  ]);
});
