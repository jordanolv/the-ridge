import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenaDisciplineIds, withoutLegacyArenaTab } from './arena-disciplines.ts';

test('les anciens boutons Discord de l’onglet Arène de Rocket League ouvrent la page Arène, focus compris', () => {
  assert.deepEqual(withoutLegacyArenaTab({ view: 'rocket-league', params: { section: 'kickoff', tab: 'tableau' } }), { view: 'arena', params: { tab: 'tableau', discipline: 'rocket-league' } });
  assert.deepEqual(withoutLegacyArenaTab({ view: 'rocket-league', params: { section: 'kickoff', edition: 'abc', match: 's1m0' } }), {
    view: 'arena',
    params: { edition: 'abc', match: 's1m0', discipline: 'rocket-league' },
  });
  assert.deepEqual(withoutLegacyArenaTab({ view: 'rocket-league', params: { section: 'shop' } }), { view: 'rocket-league', params: { section: 'shop' } });
  assert.deepEqual(withoutLegacyArenaTab({ view: 'home', params: {} }), { view: 'home', params: {} });
});

test('une discipline coupée sur l’instance disparaît de l’Arène', () => {
  assert.deepEqual(arenaDisciplineIds({ rocketLeague: true }), ['rocket-league']);
  assert.deepEqual(arenaDisciplineIds({ rocketLeague: false }), []);
});
