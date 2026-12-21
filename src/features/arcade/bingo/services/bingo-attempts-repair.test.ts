import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keepConfirmedFixes,
  planBingoAttemptsRepair,
  unwonBingoBound,
  type BingoHistory,
  type MiddayGamesCounters,
} from './bingo-attempts-repair';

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

const history: BingoHistory = { wonGames: 50, unwonGamesBound: 20 };

test('recalage Bingo : un joueur surtout Bingo (10 parties, 2 victoires, aucun autre jeu) reste intact', () => {
  const row = counters({ userId: 'bingo-fan', bingoWins: 2, bingoAttempts: 10 });
  assert.deepEqual(planBingoAttemptsRepair([row], history), []);
  assert.deepEqual(planBingoAttemptsRepair([row], { wonGames: 0, unwonGamesBound: 0 }), []);
});

test('recalage Bingo : sans Bingo gagné enregistré, aucune ligne n’est proposée', () => {
  const rows = [
    counters({ userId: 'a', bingoAttempts: 461, avalancheAttempts: 30 }),
    counters({ userId: 'b', bingoAttempts: 10, bingoWins: 2 }),
  ];
  assert.deepEqual(planBingoAttemptsRepair(rows, { wonGames: 0, unwonGamesBound: 113 }), []);
});

test('recalage Bingo : seules les participations au-delà des parties possibles sont recalées, dans [victoires, Bingos gagnés]', () => {
  const fixes = planBingoAttemptsRepair(
    [
      counters({ userId: 'gonfle', bingoWins: 4, bingoAttempts: 461, avalancheAttempts: 30, justePrixAttempts: 12, enigmeAttempts: 25 }),
      counters({ userId: 'gonfle-bingo-seul', bingoWins: 3, bingoAttempts: 300 }),
      counters({ userId: 'gonfle-autres-jeux-hauts', bingoWins: 1, bingoAttempts: 200, avalancheAttempts: 90 }),
      counters({ userId: 'gonfle-gros-gagnant', bingoWins: 20, bingoAttempts: 150, avalancheAttempts: 5 }),
      counters({ userId: 'au-plafond', bingoWins: 2, bingoAttempts: 70 }),
      counters({ userId: 'plus-que-les-autres-jeux', bingoWins: 2, bingoAttempts: 40, avalancheAttempts: 3 }),
    ],
    history,
  );

  assert.deepEqual(fixes, [
    { userId: 'gonfle', name: 'membre', wins: 4, before: 461, after: 30, ceiling: 70 },
    { userId: 'gonfle-bingo-seul', name: 'membre', wins: 3, before: 300, after: 50, ceiling: 70 },
    { userId: 'gonfle-autres-jeux-hauts', name: 'membre', wins: 1, before: 200, after: 50, ceiling: 70 },
    { userId: 'gonfle-gros-gagnant', name: 'membre', wins: 20, before: 150, after: 20, ceiling: 70 },
  ]);
});

test('recalage Bingo : une partie sans gagnant possible par jour depuis l’expiration à minuit', () => {
  assert.equal(unwonBingoBound('2026-08-31'), 1);
  assert.equal(unwonBingoBound('2026-12-21'), 113);
  assert.equal(unwonBingoBound('2026-08-01'), 0);
});

test('recalage Bingo : seules les lignes confirmées et inchangées depuis l’aperçu sont appliquées', () => {
  const planned = planBingoAttemptsRepair(
    [
      counters({ userId: 'confirme', bingoAttempts: 150, avalancheAttempts: 30 }),
      counters({ userId: 'a-rejoue', bingoAttempts: 151, avalancheAttempts: 30 }),
      counters({ userId: 'absent-apercu', bingoAttempts: 140, avalancheAttempts: 10 }),
    ],
    history,
  );
  const kept = keepConfirmedFixes(planned, [
    { userId: 'confirme', before: 150 },
    { userId: 'a-rejoue', before: 150 },
  ]);
  assert.deepEqual(kept.map((f) => f.userId), ['confirme']);
});
