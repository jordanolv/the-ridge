import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { activityLaunchIntents } from '../../../features/activity/services/activity-launch.runtime';
import { fakeActivityClient, GUILD, realFetch, SECRET, stubDiscordIdentity, VOICE } from '../../../features/activity/testing/activity-fakes';
import launchEndpoints from './launch.endpoints';

stubDiscordIdentity();

async function server() {
  const app = express();
  const router = express.Router();
  launchEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const launchContext = async (token: string, query: Record<string, string>) => {
    const response = await realFetch(`${base}/api/activity/launch-context?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: response.status, cache: response.headers.get('cache-control'), body: response.status === 200 ? await response.json() : null };
  };
  return { launchContext, close: () => listening.close() };
}

test('deux membres d’une même instance repartent chacun avec leur propre vue, une seule fois', async () => {
  const { launchContext, close } = await server();
  try {
    activityLaunchIntents.record('alice', { guildId: GUILD, channelId: VOICE }, { view: 'packs', params: {} });
    activityLaunchIntents.record('bob', { guildId: GUILD, channelId: VOICE }, { view: 'stats', params: {} });
    const query = { instanceId: 'i-voc', guildId: GUILD, channelId: VOICE };

    const [bob, alice] = await Promise.all([launchContext('jeton-bob', query), launchContext('jeton-alice', query)]);
    assert.deepEqual(bob.body, { target: { view: 'stats', params: {} } });
    assert.deepEqual(alice.body, { target: { view: 'packs', params: {} } });
    assert.equal(alice.cache, 'no-store');

    assert.deepEqual((await launchContext('jeton-alice', query)).body, { target: null });
    assert.deepEqual((await launchContext('jeton-eve', query)).body, { target: null });
  } finally {
    close();
  }
});

test('le salon annoncé par l’Activity ne sert pas à lire l’intention d’un autre salon', async () => {
  const { launchContext, close } = await server();
  try {
    activityLaunchIntents.record('eve', { guildId: GUILD, channelId: SECRET }, { view: 'packs', params: {} });
    const spoofed = await launchContext('jeton-eve', { instanceId: 'i-voc', guildId: GUILD, channelId: SECRET });
    assert.deepEqual(spoofed.body, { target: null });

    const notInInstance = await launchContext('jeton-eve', { instanceId: 'i-secret', guildId: GUILD, channelId: SECRET });
    assert.deepEqual(notInInstance.body, { target: null });
    assert.deepEqual(activityLaunchIntents.consume('eve', { guildId: GUILD, channelId: SECRET }), { view: 'packs', params: {} });
  } finally {
    close();
  }
});

test('sans jeton Discord valide : 401', async () => {
  const { launchContext, close } = await server();
  try {
    assert.equal((await launchContext('faux', { instanceId: 'i-voc' })).status, 401);
  } finally {
    close();
  }
});
