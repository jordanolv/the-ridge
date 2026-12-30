import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BINGO_PARTICIPATION_FRAGMENTS, BINGO_REWARD } from '../constants/bingo.constants';
import { bingoGameKey, payBingoWin, type BingoWin } from './bingo-settlement';
import { memoryPayouts } from '../testing/bingo-payouts-fake';

const WIN: BingoWin = { key: bingoGameKey(new Date('2026-12-30T11:00:00Z')), winnerId: 'ada', guessers: ['bob', 'ada', 'cleo', 'bob', 'ada'], guessCount: 5 };

function assertPaidOnce(w: ReturnType<typeof memoryPayouts>) {
  assert.deepEqual(Object.fromEntries(w.money), { ada: BINGO_REWARD.money + BINGO_REWARD.expeditions * 10 });
  assert.deepEqual(Object.fromEntries(w.wins), { ada: 1 });
  assert.deepEqual(Object.fromEntries(w.fragments), { bob: BINGO_PARTICIPATION_FRAGMENTS, cleo: BINGO_PARTICIPATION_FRAGMENTS });
  assert.deepEqual(w.results, ['ada']);
  assert.equal(w.games(), 1);
}

test('parcours normal : gagnant payé, participants une fois chacun, résultat et partie comptés', async () => {
  const w = memoryPayouts();
  assert.equal(await payBingoWin(w.payouts, WIN), `→ +${BINGO_REWARD.expeditions * 10}`);
  assertPaidOnce(w);
});

for (const step of ['mint', 'recordWin', 'expeditions', 'result', 'participation', 'countGame'] as const) {
  test(`interruption à l’étape ${step} : la reprise complète sans rien verser deux fois`, async () => {
    const w = memoryPayouts({ step, times: 1 });
    await assert.rejects(payBingoWin(w.payouts, WIN), new RegExp(step));
    await payBingoWin(w.payouts, WIN);
    assertPaidOnce(w);
  });
}

test('reprises répétées puis simultanées : chaque gain reste versé une seule fois', async () => {
  const w = memoryPayouts({ step: 'participation', times: 2 });
  await assert.rejects(payBingoWin(w.payouts, WIN));
  await assert.rejects(payBingoWin(w.payouts, WIN));
  for (let i = 0; i < 3; i++) await payBingoWin(w.payouts, WIN);
  await Promise.all(Array.from({ length: 5 }, () => payBingoWin(w.payouts, WIN)));
  assertPaidOnce(w);
});

test('deux parties différentes ont des reçus distincts : la seconde est bien payée', async () => {
  const w = memoryPayouts();
  await payBingoWin(w.payouts, WIN);
  await payBingoWin(w.payouts, { ...WIN, key: bingoGameKey(new Date('2026-12-31T11:00:00Z')) });
  assert.deepEqual(Object.fromEntries(w.wins), { ada: 2 });
  assert.equal(w.games(), 2);
});
