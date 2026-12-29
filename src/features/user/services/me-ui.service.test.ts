import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TabTarget } from './profile-card/tabs';
import { viewerTheme } from './me-ui.service';

const target = (id: string, cardTheme?: string) =>
  ({ user: { id }, member: null, account: { profil: { cardTheme } } }) as unknown as TabTarget;

test('/me sur son propre profil : le design équipé du profil, sans relire la base', async () => {
  const theme = await viewerTheme(target('alice', '2026'), 'alice', async () => {
    throw new Error('lecture inutile');
  });
  assert.equal(theme.id, '2026');
});

test('/me sur le profil d’un autre : le design de celui qui regarde, pas celui du profil affiché', async () => {
  const reads: string[] = [];
  const readTheme = async (userId: string) => {
    reads.push(userId);
    return userId === 'bob' ? '2026' : null;
  };
  assert.equal((await viewerTheme(target('alice'), 'bob', readTheme)).id, '2026');
  assert.equal((await viewerTheme(target('bob', '2026'), 'alice', readTheme)).id, 'classique');
  assert.deepEqual(reads, ['bob', 'alice']);
});

test('design expiré, retiré ou lecture impossible : la carte reste dans le design par défaut', async () => {
  assert.equal((await viewerTheme(target('alice', 'theme-supprime'), 'alice')).id, 'classique');
  assert.equal((await viewerTheme(target('alice'), 'alice')).id, 'classique');
  assert.equal((await viewerTheme(target('alice'), 'bob', async () => { throw new Error('base injoignable'); })).id, 'classique');
});
