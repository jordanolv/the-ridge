import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ArenaMatchView, ArenaStandingView } from '../../../src/features/arena/arena.types';
import { bracketLayout, focusedRound, hasVisibleResults, roundProgress, standingRanks, TIEBREAK_COLUMNS } from './arena-board.ts';

const match = (state: ArenaMatchView['state']) => ({ state }) as ArenaMatchView;
const round = (resolved: boolean, ...states: ArenaMatchView['state'][]) => ({ resolved, matches: states.map(match) });

test('un tableau final passe en colonnes seulement si chaque tour garde sa largeur, sinon tour par tour', () => {
  assert.equal(bracketLayout(1280, 4), 'columns');
  assert.equal(bracketLayout(700, 4), 'stacked');
  assert.equal(bracketLayout(358, 2), 'stacked');
  assert.equal(bracketLayout(1280, 0), 'stacked');
});

test('chaque journée dit si elle est jouée, à regarder ou à venir, sans rien dire du résultat', () => {
  assert.deepEqual(roundProgress(round(true, 'unseen', 'revealed', 'unseen')), { kind: 'unseen', count: 2 });
  assert.deepEqual(roundProgress(round(true, 'revealed')), { kind: 'played' });
  assert.deepEqual(roundProgress(round(false, 'scheduled')), { kind: 'upcoming' });
});

test('la journée mise en avant est la première à regarder, sinon la prochaine à jouer', () => {
  assert.equal(focusedRound([round(true, 'revealed'), round(true, 'unseen'), round(false, 'scheduled')]), 1);
  assert.equal(focusedRound([round(true, 'revealed'), round(false, 'scheduled')]), 1);
  assert.equal(focusedRound([round(true, 'revealed')]), null);
});

test('le classement montre les départages du moteur et reconnaît une table sans résultat visible', () => {
  const standing = { wins: 2, losses: 1, gamesWon: 5, gamesLost: 7, buchholz: 4 } as ArenaStandingView;
  assert.equal(TIEBREAK_COLUMNS['game-diff']!.value(standing), '-2');
  assert.equal(TIEBREAK_COLUMNS['game-diff']!.value({ ...standing, gamesWon: 9 }), '+2');
  assert.equal(TIEBREAK_COLUMNS['games-won']!.value(standing), '5');
  assert.equal(TIEBREAK_COLUMNS.buchholz!.value(standing), '4');
  assert.equal(TIEBREAK_COLUMNS['head-to-head'], undefined);
  assert.equal(hasVisibleResults([{ wins: 0, losses: 0 }]), false);
  assert.equal(hasVisibleResults([{ wins: 0, losses: 1 }]), true);
});

test('classé au bilan, deux joueurs au même bilan partagent leur rang : aucun départage n’est affirmé', () => {
  const standings = [
    { wins: 2, losses: 0 },
    { wins: 2, losses: 0 },
    { wins: 1, losses: 1 },
    { wins: 0, losses: 2 },
  ];
  assert.deepEqual(standingRanks(standings, 'record'), [1, 1, 3, 4]);
  assert.deepEqual(standingRanks(standings, 'position'), [1, 2, 3, 4]);
});
