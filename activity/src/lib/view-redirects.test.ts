import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectTarget } from './view-redirects.ts';

test('Peak Hunters s’ouvre dans Ridge TCG, sous-onglet et album d’un membre compris', () => {
  assert.deepEqual(redirectTarget({ view: 'peak-hunters', params: { section: 'packs' } }), { view: 'tcg', params: { section: 'peak-hunters', tab: 'packs' } });
  assert.deepEqual(redirectTarget({ view: 'peak-hunters', params: { section: 'collection', user: '123456789012345678' } }), {
    view: 'tcg',
    params: { section: 'peak-hunters', tab: 'collection', user: '123456789012345678' },
  });
  assert.deepEqual(redirectTarget({ view: 'peak-hunters', params: {} }), { view: 'tcg', params: { section: 'peak-hunters' } });
});

test('Classements s’ouvre dans Stats & classements, classement demandé compris', () => {
  assert.deepEqual(redirectTarget({ view: 'leaderboards', params: { board: 'voice' } }), { view: 'stats', params: { section: 'leaderboards', board: 'voice' } });
  assert.deepEqual(redirectTarget({ view: 'leaderboards', params: {} }), { view: 'stats', params: { section: 'leaderboards' } });
});

test('les autres vues ne bougent pas, l’ancien onglet Arène de Rocket League mène à l’Arène', () => {
  assert.deepEqual(redirectTarget({ view: 'stats', params: {} }), { view: 'stats', params: {} });
  assert.deepEqual(redirectTarget({ view: 'rocket-league', params: { section: 'kickoff' } }), { view: 'arena', params: { discipline: 'rocket-league' } });
});
