import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byTournamentId } from './rl-tournament.repository';

test('un identifiant qui ne peut pas être un tournoi ne lance aucune requête', async () => {
  let queried = false;
  for (const id of ['', 'test', '1234', 'f'.repeat(23), 'g'.repeat(24)]) {
    assert.equal(await byTournamentId(id, async () => { queried = true; return 'doc'; }), null);
  }
  assert.equal(queried, false);
});

test('une erreur de la base remonte au lieu de passer pour un tournoi introuvable', async () => {
  const outage = new Error('connection closed');
  await assert.rejects(byTournamentId('a'.repeat(24), async () => { throw outage; }), outage);
  assert.equal(await byTournamentId('A1'.repeat(12), async () => 'doc'), 'doc');
  assert.equal(await byTournamentId('a'.repeat(24), async () => null), null);
});
