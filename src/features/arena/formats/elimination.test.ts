import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildElimination, loserId, seedOrder, winnerId } from './elimination';
import { entrantIds, favouritePlay, playTournament, randomPlay } from './format.testing';
import type { ArenaMatch, FormatConfig } from './format.types';

const single = (bestOf: 3 | 5 = 3): FormatConfig => ({ phases: [{ kind: 'single-elimination', bestOf, finalBestOf: 5 }], tiebreaks: [] });
const double = (grandFinalReset = true): FormatConfig => ({ phases: [{ kind: 'double-elimination', bestOf: 3, grandFinalReset }], tiebreaks: [] });

function losses(matches: readonly ArenaMatch[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const match of matches) {
    const loser = loserId(match);
    if (loser) count.set(loser, (count.get(loser) ?? 0) + 1);
  }
  return count;
}

function assertFeedersFirst(matches: readonly ArenaMatch[]) {
  const byId = new Map(matches.map(match => [match.id, match]));
  for (const match of matches) {
    for (const source of match.from) {
      if (!source) continue;
      const feeder = byId.get(source.match);
      if (feeder) assert.ok(feeder.step < match.step, `${feeder.id} (passage ${feeder.step}) doit précéder ${match.id} (passage ${match.step})`);
    }
  }
}

test('ordre des têtes de série : 1 et 2 ne peuvent se croiser qu’en finale', () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual([...seedOrder(32)].sort((x, y) => x - y), Array.from({ length: 32 }, (_, i) => i + 1));
});

test('double élimination à 8 : upper, lower, grande finale et reset aux bons passages', () => {
  const matches = buildElimination({ phaseIndex: 1, phase: { kind: 'double-elimination', bestOf: 5, grandFinalReset: true }, entrants: 8, firstStep: 5 });
  assert.deepEqual(
    matches.map(match => `${match.id}@${match.step}`),
    ['u0m0@5', 'u0m1@5', 'u0m2@5', 'u0m3@5', 'u1m0@6', 'u1m1@6', 'u2m0@7', 'l0m0@6', 'l0m1@6', 'l1m0@7', 'l1m1@7', 'l2m0@8', 'l3m0@9', 'gf@10', 'gf-reset@11'],
  );
  assert.deepEqual(matches.find(match => match.id === 'l1m0')?.from, [{ match: 'u1m1', take: 'loser' }, { match: 'l0m0', take: 'winner' }]);
  assert.deepEqual(matches.find(match => match.id === 'gf-reset')?.from, [{ match: 'gf', take: 'played' }, { match: 'gf', take: 'played' }]);
  assert.ok(matches.every(match => match.phase === 1 && match.bestOf === 5));
});

test('élimination simple à 6 : les têtes de série 1 et 2 sont exemptées du premier tour', () => {
  const matches = buildElimination({ phaseIndex: 0, phase: { kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }, entrants: 6, firstStep: 0 });
  assert.equal(matches.length, 5);
  const opening = matches.filter(match => match.round === 0);
  assert.deepEqual(
    opening.map(match => match.seeds),
    [
      [4, 5],
      [3, 6],
    ],
  );
  const semis = matches.filter(match => match.round === 1);
  assert.deepEqual(
    semis.map(match => match.seeds),
    [
      [1, null],
      [2, null],
    ],
  );
  assert.deepEqual(
    matches.map(match => match.id),
    ['r0m0', 'r0m1', 'r1m0', 'r1m1', 'r2m0'],
  );
  assert.equal(matches.find(match => match.id === 'r2m0')?.bestOf, 5);
});

for (const size of [2, 3, 5, 6, 7, 8, 11, 12, 16, 23, 32]) {
  test(`élimination simple à ${size} : ${size - 1} matchs, le favori gagne et chaque match suit ses feeders`, () => {
    const { matches } = playTournament(single(), entrantIds(size), favouritePlay);
    assert.equal(matches.length, size - 1);
    assert.ok(matches.every(match => match.winner));
    assertFeedersFirst(matches);
    const final = matches.find(match => match.round === Math.max(...matches.map(other => other.round)))!;
    assert.equal(winnerId(final), 'p1');
    assert.equal(loserId(final), 'p2');
    assert.ok([...losses(matches).values()].every(count => count === 1));
  });
}

for (const size of [3, 4, 5, 6, 7, 9, 12, 13, 16, 20, 32]) {
  test(`double élimination à ${size} : chacun sort après deux défaites, le champion après au plus une`, () => {
    for (const salt of ['a', 'b', 'c']) {
      const { matches } = playTournament(double(), entrantIds(size), randomPlay(`${size}${salt}`));
      const played = matches.filter(match => match.winner);
      assertFeedersFirst(matches);
      const count = losses(played);
      const reset = matches.find(match => match.id === 'gf-reset')!;
      const final = reset.winner ? reset : matches.find(match => match.id === 'gf')!;
      const champion = winnerId(final)!;
      assert.ok((count.get(champion) ?? 0) <= 1, `${champion} a perdu ${count.get(champion)} fois`);
      for (const id of entrantIds(size)) if (id !== champion) assert.equal(count.get(id), 2, `${id} sorti après ${count.get(id)} défaite(s)`);
      assert.equal(played.length, 2 * size - 2 + (reset.winner ? 1 : 0));
      assert.equal(Boolean(reset.skipped), !reset.winner);
    }
  });
}

test('double élimination sans reset : la grande finale est décisive', () => {
  const { matches } = playTournament(double(false), entrantIds(8), favouritePlay);
  assert.equal(matches.some(match => match.id === 'gf-reset'), false);
  assert.equal(winnerId(matches.find(match => match.id === 'gf')!), 'p1');
});

test('double élimination : le vainqueur du lower qui gagne la grande finale force le reset', () => {
  const underdog = randomPlay('reset');
  const { matches } = playTournament(double(), entrantIds(4), function* (match) {
    if (match.id === 'gf') return { wins: [1, 2], winner: 'b', games: [], replays: [] };
    return yield* underdog(match);
  });
  const reset = matches.find(match => match.id === 'gf-reset')!;
  const grandFinal = matches.find(match => match.id === 'gf')!;
  assert.deepEqual([reset.a, reset.b], [grandFinal.a, grandFinal.b]);
  assert.ok(reset.winner);
});
