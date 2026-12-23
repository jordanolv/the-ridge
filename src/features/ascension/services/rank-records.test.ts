import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankRecords } from './ascension.service';

test('le classement numérote dans l’ordre et fait partager la place aux ex aequo', () => {
  const ranks = rankRecords([
    { userId: 'a', displayName: 'A', bestMs: 60_000 },
    { userId: 'b', displayName: 'B', bestMs: 61_000 },
    { userId: 'c', displayName: 'C', bestMs: 61_000 },
    { userId: 'd', displayName: 'D', bestMs: 70_000 },
  ]).map(entry => entry.rank);
  assert.deepEqual(ranks, [1, 2, 2, 4]);
});
