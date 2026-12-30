import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ArenaEditionView, ArenaMatchView } from '../../../src/features/arena/arena.types';
import { focusedTab, matchFocus } from './arena-focus.ts';

const match = (id: string, overrides: Partial<ArenaMatchView>): ArenaMatchView =>
  ({ id, code: id, phase: 0, stage: 'swiss', round: 0, slot: 0, bestOf: 3, a: { kind: 'pending', from: '' }, b: { kind: 'pending', from: '' }, state: 'unseen', watchable: true, mine: false, ...overrides }) as ArenaMatchView;

const board = (matches: ArenaMatchView[]) =>
  ({ id: 'edition-1', phases: [{ sections: [{ rounds: [{ matches }] }] }] }) as unknown as ArenaEditionView;

test('un bouton de Discord ouvre le bon onglet de l’Arène, anciens liens compris', () => {
  assert.equal(focusedTab({ tab: 'classements' }), 'classements');
  assert.equal(focusedTab({ tab: 'pilote' }), 'profil');
  assert.equal(focusedTab({ tab: 'profil' }), 'profil');
  assert.equal(focusedTab({ edition: 'edition-1', match: 's1m0' }), 'tableau');
  assert.equal(focusedTab({ tab: 'inconnu' }), null);
  assert.equal(focusedTab(undefined), null);
});

test('un replay demandé depuis Discord respecte l’anti-spoiler du tableau', () => {
  const current = board([match('s1m0', {}), match('s2m0', { watchable: false }), match('s1m1', { state: 'revealed' }), match('gf-reset', { state: 'skipped', watchable: false })]);
  assert.deepEqual(matchFocus({ edition: 'edition-1', match: 's1m0' }, current), { kind: 'open', editionId: 'edition-1', matchId: 's1m0', revealed: false });
  assert.deepEqual(matchFocus({ edition: 'edition-1', match: 's1m1' }, current), { kind: 'open', editionId: 'edition-1', matchId: 's1m1', revealed: true });
  assert.deepEqual(matchFocus({ edition: 'edition-1', match: 's2m0' }, current), { kind: 'locked' });
  assert.deepEqual(matchFocus({ edition: 'edition-1', match: 'absent' }, current), { kind: 'locked' });
  assert.deepEqual(matchFocus({ edition: 'edition-1', match: 'gf-reset' }, current), { kind: 'skipped' });
  assert.deepEqual(matchFocus({ edition: 'edition-0', match: 'gf' }, current), { kind: 'open', editionId: 'edition-0', matchId: 'gf', revealed: false });
  assert.deepEqual(matchFocus({ tab: 'tableau' }, current), { kind: 'none' });
});
