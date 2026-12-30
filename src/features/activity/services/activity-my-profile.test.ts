import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myProfileSummary, saveMyBio, type ActivityMyProfileDeps, type MyProfileAccount } from './activity-my-profile';

function harness(account: MyProfileAccount | null, rocketLeague: { enabled: boolean; epicName?: string | null } = { enabled: true }) {
  const writes: [string, string | null][] = [];
  const deps: ActivityMyProfileDeps = {
    readAccount: async () => account,
    writeBio: async (userId, bio) => {
      writes.push([userId, bio]);
      return account !== null;
    },
    rocketLeague: { enabled: () => rocketLeague.enabled, epicName: async () => rocketLeague.epicName ?? null },
  };
  return { deps, writes };
}

test('Mon profil rend la bio, le compte Epic lié et la date d’arrivée', async () => {
  const { deps } = harness({ bio: 'Grimpeur', registeredAt: new Date('2025-03-01T10:00:00Z') }, { enabled: true, epicName: 'Lyra.RL' });
  assert.deepEqual(await myProfileSummary('alice', deps), {
    bio: 'Grimpeur',
    bioMaxLength: 500,
    rocketLeague: { epicName: 'Lyra.RL' },
    memberSince: '2025-03-01T10:00:00.000Z',
  });
});

test('sans Rocket League branché, aucun bloc Epic ; sans compte, rien de faux', async () => {
  const { deps } = harness(null, { enabled: false });
  assert.deepEqual(await myProfileSummary('alice', deps), { bio: null, bioMaxLength: 500, rocketLeague: null, memberSince: null });
});

test('un lien Epic illisible ne casse pas la page', async () => {
  const { deps } = harness({ bio: null, registeredAt: null });
  deps.rocketLeague.epicName = async () => {
    throw new Error('mongo');
  };
  assert.deepEqual((await myProfileSummary('alice', deps)).rocketLeague, { epicName: null });
});

test('la bio enregistrée est rognée, une bio vide la retire, une bio trop longue n’écrit rien', async () => {
  const { deps, writes } = harness({ bio: null, registeredAt: null });
  assert.deepEqual(await saveMyBio('alice', '  Vocal tous les soirs ', deps), { ok: true, bio: 'Vocal tous les soirs' });
  assert.deepEqual(await saveMyBio('alice', '', deps), { ok: true, bio: null });
  assert.deepEqual(await saveMyBio('alice', 'a'.repeat(501), deps), { ok: false, reason: 'too-long' });
  assert.deepEqual(await saveMyBio('alice', { bio: 'x' }, deps), { ok: false, reason: 'invalid' });
  assert.deepEqual(writes, [
    ['alice', 'Vocal tous les soirs'],
    ['alice', null],
  ]);
});

test('sans compte en base, la bio n’est pas enregistrée', async () => {
  const { deps } = harness(null);
  assert.deepEqual(await saveMyBio('alice', 'Salut', deps), { ok: false, reason: 'no-account' });
});
