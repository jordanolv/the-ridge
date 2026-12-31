import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenaLiveLabel, hasArenaSpotlight } from './arena-live-label.ts';

test('pastille de l Arène : « en cours » seulement pendant le tournoi', () => {
  assert.equal(arenaLiveLabel([]), null);
  assert.equal(arenaLiveLabel([{ status: 'registration' }]), 'Inscriptions ouvertes');
  assert.equal(arenaLiveLabel([{ status: 'awards' }]), 'Remise des prix');
  assert.equal(arenaLiveLabel([{ status: 'awards' }, { status: 'running' }, { status: 'registration' }]), 'Tournoi en cours');
  assert.equal(arenaLiveLabel([{ status: 'awards' }, { status: 'registration' }]), 'Inscriptions ouvertes');
});

test('visibilité de l’Arène : onglet et bannière Rocket League masqués sans édition annoncée', () => {
  const rl = { discipline: { id: 'rocket-league' } };
  const other = { discipline: { id: 'valorant' } };

  assert.equal(hasArenaSpotlight([]), false);
  assert.equal(hasArenaSpotlight([], 'rocket-league'), false);

  assert.equal(hasArenaSpotlight([rl]), true);
  assert.equal(hasArenaSpotlight([rl], 'rocket-league'), true);

  assert.equal(hasArenaSpotlight([other]), true);
  assert.equal(hasArenaSpotlight([other], 'rocket-league'), false);
});
