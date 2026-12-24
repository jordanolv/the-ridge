import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, rankingKey } from './courses';

test('les records d’avant le retrait du souffle (rangés sous l’id seul) sortent des classements', () => {
  const keys = COURSES.map(rankingKey);
  assert.equal(new Set(keys).size, COURSES.length);
  for (const course of COURSES) assert.notEqual(rankingKey(course), course.id);
});
