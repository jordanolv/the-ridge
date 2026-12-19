import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { ActivityPackOpeningRepository } from '../../../features/activity/repositories/activity-pack-opening.repository';
import { reservedRecord } from '../../../features/activity/services/pack-opening.store';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { memoryPackOpeningStore } from '../../../features/activity/testing/pack-opening-fakes';
import packsEndpoints from './packs.endpoints';

stubDiscordIdentity();

const memory = memoryPackOpeningStore();
Object.assign(ActivityPackOpeningRepository, memory.store);
memory.records.set('ouverture-alice', {
  ...reservedRecord({ openingId: 'ouverture-alice', userId: 'alice', guildId: 'g', requestId: 'r-alice', tier: 'sentier', createdAt: new Date() }),
  state: 'opened',
  publishStatus: 'pending',
  publishDeadlineAt: new Date(Date.now() + 60_000),
});

async function server() {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  packsEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const post = async (path: string, token: string, body: unknown = {}) => {
    const response = await realFetch(`${base}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.status;
  };
  return { post, close: () => listening.close() };
}

test('une ouverture sans clé de requête valide est refusée avant tout tirage', async () => {
  const { post, close } = await server();
  try {
    assert.equal(await post('/api/activity/packs/open', 'jeton-alice', { tier: 'sentier' }), 400);
    assert.equal(await post('/api/activity/packs/open', 'jeton-alice', { tier: 'sentier', requestId: { $gt: '' } }), 400);
    assert.equal(await post('/api/activity/packs/open', 'jeton-alice', { tier: 'diamant', requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/packs/open', 'faux', { tier: 'sentier', requestId: 'clic-0001' }), 401);
  } finally {
    close();
  }
});

test('seul l’auteur d’une ouverture peut signaler la fin de son animation', async () => {
  const { post, close } = await server();
  try {
    assert.equal(await post('/api/activity/packs/openings/ouverture-alice/revealed', 'jeton-bob'), 404);
    assert.equal(await post('/api/activity/packs/openings/inconnue/revealed', 'jeton-alice'), 404);
    assert.equal(memory.records.get('ouverture-alice')!.revealedAt, null);
  } finally {
    close();
  }
});
