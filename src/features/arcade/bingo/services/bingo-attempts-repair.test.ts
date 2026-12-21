import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepConfirmedFixes, planBingoAttemptsRepair, type MiddayGamesCounters } from './bingo-attempts-repair';

const counters = (overrides: Partial<MiddayGamesCounters>): MiddayGamesCounters => ({
  userId: 'u',
  name: 'membre',
  bingoWins: 0,
  bingoAttempts: 0,
  avalancheAttempts: 0,
  justePrixAttempts: 0,
  enigmeAttempts: 0,
  ...overrides,
});

test('recalage Bingo : gonflé → max(victoires, autres jeux du midi), cohérent → inchangé, victoires intactes', () => {
  const fixes = planBingoAttemptsRepair([
    counters({ userId: 'gonfle', bingoWins: 4, bingoAttempts: 461, avalancheAttempts: 30, justePrixAttempts: 12, enigmeAttempts: 25 }),
    counters({ userId: 'bingo-seul', bingoWins: 3, bingoAttempts: 50 }),
    counters({ userId: 'coherent', bingoWins: 2, bingoAttempts: 20, avalancheAttempts: 22 }),
    counters({ userId: 'egal', bingoWins: 5, bingoAttempts: 5 }),
    counters({ userId: 'jamais', avalancheAttempts: 10 }),
  ]);

  assert.deepEqual(fixes, [
    { userId: 'gonfle', name: 'membre', wins: 4, before: 461, after: 30 },
    { userId: 'bingo-seul', name: 'membre', wins: 3, before: 50, after: 3 },
  ]);
});

test('recalage Bingo : seules les lignes confirmées et inchangées depuis l’aperçu sont appliquées', () => {
  const planned = planBingoAttemptsRepair([
    counters({ userId: 'confirme', bingoAttempts: 50, avalancheAttempts: 30 }),
    counters({ userId: 'a-rejoue', bingoAttempts: 51, avalancheAttempts: 30 }),
    counters({ userId: 'absent-apercu', bingoAttempts: 40, avalancheAttempts: 10 }),
  ]);
  const kept = keepConfirmedFixes(planned, [
    { userId: 'confirme', before: 50 },
    { userId: 'a-rejoue', before: 50 },
  ]);
  assert.deepEqual(kept.map((f) => f.userId), ['confirme']);
});
