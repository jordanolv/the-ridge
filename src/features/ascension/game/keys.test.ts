import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REACH } from './constants';
import { COURSES } from './courses';
import { assignKeys, GRIP_KEYS, JETE_KEY } from './keys';
import { levelFor } from './level';

test('une prise de jeté prend toujours Espace, les autres une des quatre lettres', () => {
  const keys = assignKeys(7, [
    { x1: 100, x2: 100, y: 10, jete: false },
    { x1: 120, x2: 120, y: 120, jete: true },
  ]);
  assert.ok((GRIP_KEYS as readonly string[]).includes(keys[0]));
  assert.equal(keys[1], JETE_KEY);
});

test('des prises voisines ne partagent pas une touche tant qu’il en reste une libre', () => {
  const spots = [0, 1, 2, 3].map(i => ({ x1: 200 + i * 10, x2: 200 + i * 10, y: i * 20, jete: false }));
  assert.equal(new Set(assignKeys(3, spots)).size, 4);
});

test('les touches d’une voie ne dépendent que de sa graine', () => {
  const spots = Array.from({ length: 40 }, (_, i) => ({ x1: (i * 37) % 400, x2: (i * 37) % 400, y: i * 30, jete: i % 9 === 0 }));
  assert.deepEqual(assignKeys(11, spots), assignKeys(11, spots));
  assert.notDeepEqual(assignKeys(11, spots), assignKeys(12, spots));
});

for (const course of COURSES) {
  test(`${course.name} : les prises de jeté sont celles des écarts, et deux prises à portée l’une de l’autre ont presque toujours deux touches`, () => {
    const level = levelFor(course);
    const gaps = level.features.filter(f => f.kind === 'gap');
    const jetes = level.holds.filter(hold => hold.key === JETE_KEY);
    assert.equal(jetes.length, gaps.length);
    for (const hold of jetes) assert.ok(gaps.some(gap => hold.y === gap.y2));

    let close = 0;
    let shared = 0;
    for (const a of level.holds) {
      for (const b of level.holds) {
        if (b.id <= a.id || a.key === JETE_KEY || b.key === JETE_KEY) continue;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > REACH.radius ** 2) continue;
        close++;
        if (a.key === b.key) shared++;
      }
    }
    assert.ok(shared / close < 0.05, `${shared} paires sur ${close} partagent une touche`);
  });
}
