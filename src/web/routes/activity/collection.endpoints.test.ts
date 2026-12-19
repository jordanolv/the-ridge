import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { CollectionMountain, CollectionSummary } from '../../../features/activity/activity.types';
import { peakHuntersCollection } from '../../../features/activity/services/collections/peak-hunters.collection';
import { BOT, fakeActivityClient, GUILD, MEMBER, realFetch, STRANGER, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import collectionEndpoints from './collection.endpoints';

stubDiscordIdentity();
process.env.GUILD_ID = GUILD;

const discovered = (userId: string): CollectionMountain[] => [
  { id: `sommet-de-${userId}`, label: 'Sommet', rarity: 'rare', image: '', thumbnail: '', unlockedAt: 1_000, altitude: '1 m', elevation: 1, countries: [], flags: [], lat: null, lng: null },
];
peakHuntersCollection.items = async userId => discovered(userId);

async function server() {
  const app = express();
  const router = express.Router();
  collectionEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const collection = async (token: string, userId?: string) => {
    const query = userId === undefined ? '' : `?${new URLSearchParams({ userId })}`;
    const response = await realFetch(`${base}/api/activity/collection${query}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: response.status, body: response.status === 200 ? ((await response.json()) as CollectionSummary) : null };
  };
  return { collection, close: () => listening.close() };
}

test('sans cible, chacun reçoit sa propre collection', async () => {
  const { collection, close } = await server();
  try {
    const { body } = await collection('jeton-alice');
    assert.deepEqual(body?.owner, { id: 'alice', displayName: 'alice', self: true });
    assert.equal(body?.notice, null);
    assert.deepEqual(body?.collection, { id: 'peak-hunters', label: 'Peak Hunters' });
    assert.equal(body?.mountains[0].id, 'sommet-de-alice');
  } finally {
    close();
  }
});

test('« Voir sa collection » : l’album d’un autre membre du serveur, en lecture seule', async () => {
  const { collection, close } = await server();
  try {
    const { body } = await collection('jeton-bob', MEMBER);
    assert.deepEqual(body?.owner, { id: MEMBER, displayName: 'Zoé', self: false });
    assert.equal(body?.notice, null);
    assert.equal(body?.mountains[0].id, `sommet-de-${MEMBER}`);
  } finally {
    close();
  }
});

test('cible invalide, hors serveur ou bot : repli sur sa propre collection, rien sur la cible', async () => {
  const { collection, close } = await server();
  try {
    for (const target of [STRANGER, BOT, 'pas-un-id', '{"$ne":null}']) {
      const { status, body } = await collection('jeton-alice', target);
      assert.equal(status, 200);
      assert.deepEqual(body?.owner, { id: 'alice', displayName: 'alice', self: true }, target);
      assert.equal(body?.notice, 'member-unavailable');
      assert.ok(!JSON.stringify(body).includes(target), target);
    }
  } finally {
    close();
  }
});

test('un compte hors du serveur ne consulte que sa propre collection', async () => {
  const { collection, close } = await server();
  try {
    const { body } = await collection('jeton-intrus', MEMBER);
    assert.equal(body?.owner.id, 'intrus');
    assert.equal(body?.notice, 'member-unavailable');
    assert.equal(body?.mountains[0].id, 'sommet-de-intrus');
  } finally {
    close();
  }
});

test('sans jeton Discord valide : 401', async () => {
  const { collection, close } = await server();
  try {
    assert.equal((await collection('faux', MEMBER)).status, 401);
  } finally {
    close();
  }
});
