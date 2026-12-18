import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { fakeParty, fakePartyActions } from '../../../features/activity/testing/party-fakes';
import { partyActionEndpoints } from './party-actions.endpoints';

stubDiscordIdentity();

async function server(parties = [fakeParty()]) {
  const fakes = fakePartyActions(parties);
  const app = express();
  app.use(express.json());
  const router = express.Router();
  partyActionEndpoints(() => fakes.deps)(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const post = async (path: string, token: string | null, body: unknown = {}) => {
    const response = await realFetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: response.headers.get('content-type')?.includes('json') ? await response.json() : null };
  };
  return { post, writes: fakes.writes, close: () => listening.close() };
}

test('le membre inscrit est toujours celui du jeton, jamais celui annoncé dans la requête', async () => {
  const party = fakeParty();
  const { post, writes, close } = await server([party]);
  try {
    const response = await post(`/api/activity/parties/${party._id}/join`, 'jeton-bob', { userId: 'alice' });
    assert.equal(response.status, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.party.joined, true);
    assert.deepEqual(writes, ['join:bob']);
    assert.deepEqual(party.participants, ['bob']);
  } finally {
    close();
  }
});

test('sans jeton Discord valide : 401, et rien n’est écrit', async () => {
  const party = fakeParty();
  const { post, writes, close } = await server([party]);
  try {
    assert.equal((await post(`/api/activity/parties/${party._id}/join`, null)).status, 401);
    assert.equal((await post(`/api/activity/parties/${party._id}/join`, 'faux')).status, 401);
    assert.deepEqual(writes, []);
  } finally {
    close();
  }
});

test('action inconnue : 404', async () => {
  const party = fakeParty();
  const { post, writes, close } = await server([party]);
  try {
    assert.equal((await post(`/api/activity/parties/${party._id}/delete`, 'jeton-alice')).status, 404);
    assert.deepEqual(writes, []);
  } finally {
    close();
  }
});
