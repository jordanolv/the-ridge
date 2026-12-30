import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenaLiveLabel } from './arena-live-label.ts';

test('pastille de l Arène : « en cours » seulement pendant le tournoi', () => {
  assert.equal(arenaLiveLabel([]), null);
  assert.equal(arenaLiveLabel([{ status: 'registration' }]), 'Inscriptions ouvertes');
  assert.equal(arenaLiveLabel([{ status: 'awards' }]), 'Remise des prix');
  assert.equal(arenaLiveLabel([{ status: 'awards' }, { status: 'running' }, { status: 'registration' }]), 'Tournoi en cours');
  assert.equal(arenaLiveLabel([{ status: 'awards' }, { status: 'registration' }]), 'Inscriptions ouvertes');
});
