import { AscensionProfileRepository } from '../../../features/ascension/repositories/ascension-profile.repository';
import { UserService } from '../../../features/user/services/user.service';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { AscensionRunStart } from '../../../features/ascension/ascension.types';
import { fakeActivityClient, GUILD, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import ascensionEndpoints from './ascension.endpoints';

stubDiscordIdentity();
process.env.GUILD_ID = GUILD;

async function post(token: string, endpoint: 'start' | 'character', payload: Record<string, unknown>) {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  ascensionEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  try {
    const response = await realFetch(`http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/activity/ascension/${endpoint}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
  } finally {
    listening.close();
  }
}

const startRun = (token: string, courseId = 'ridge') => post(token, 'start', { courseId });

test('une course Ascension est réservée aux membres du serveur', async () => {
  const outsider = await startRun('jeton-intrus');
  assert.equal(outsider.status, 403);
  assert.equal(outsider.cache, 'no-store');

  const member = await startRun('jeton-alice');
  assert.equal(member.status, 200);
  assert.equal(member.cache, 'no-store');
  assert.equal(typeof (member.body as AscensionRunStart).runId, 'string');
});

test('une course se lance sur une montagne connue', async () => {
  const unknown = await startRun('jeton-alice', 'mont-inconnu');
  assert.equal(unknown.status, 400);
});

test('équipement réservé à Aube et aux skins achetés à vie', async t => {
  let stored = 'givre';
  const owned: string[] = ['givre'];
  t.mock.method(UserService, 'ownedAscensionSkins', async () => owned);
  t.mock.method(AscensionProfileRepository, 'characterOf', async () => stored);
  t.mock.method(AscensionProfileRepository, 'resetIfEquipped', async () => { stored = 'aube'; });
  t.mock.method(AscensionProfileRepository, 'setCharacter', async (_id: string, id: string) => { stored = id; });
  const equip = async (id: string) => (await post('jeton-alice', 'character', { characterId: id })).status;
  assert.equal(await equip('inconnu'), 400);
  assert.equal(await equip('givre'), 403);
  assert.equal(stored, 'aube');
  assert.equal(await equip('iron-man'), 403);
  owned.push('iron-man');
  assert.equal(await equip('iron-man'), 200);
  assert.equal(stored, 'iron-man');
  assert.equal(await equip('aube'), 200);
  assert.equal(await equip('iron-man'), 200);
  assert.equal(await equip('astronaute'), 403);
  assert.equal(stored, 'iron-man');
  owned.push('astronaute');
  assert.equal(await equip('astronaute'), 200);
  assert.equal(stored, 'astronaute');
});
