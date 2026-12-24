import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { KickoffEditionView, KickoffMatchView } from '../../../src/features/kickoff/kickoff.types';
import { focusedTab, matchFocus } from './kickoff-focus.ts';

const match = (id: string, overrides: Partial<KickoffMatchView>): KickoffMatchView =>
  ({ id, code: id, stage: 'swiss', round: 0, slot: 0, bestOf: 3, a: { kind: 'pending', from: '' }, b: { kind: 'pending', from: '' }, state: 'unseen', watchable: true, mine: false, ...overrides }) as KickoffMatchView;

const board = (matches: KickoffMatchView[]) =>
  ({ id: 'edition-1', stages: { swiss: [{ matches }], upper: [], lower: [], final: [] } }) as unknown as KickoffEditionView;

test('un bouton de Discord ouvre le bon onglet de la Kickoff', () => {
  assert.equal(focusedTab({ tab: 'classements' }), 'classements');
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
