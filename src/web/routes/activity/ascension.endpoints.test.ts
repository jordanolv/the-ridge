import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { AscensionRunStart } from '../../../features/ascension/ascension.types';
import { fakeActivityClient, GUILD, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import ascensionEndpoints from './ascension.endpoints';

stubDiscordIdentity();
process.env.GUILD_ID = GUILD;

async function startRun(token: string, courseId: string = 'ridge') {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  ascensionEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  try {
    const response = await realFetch(`http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/activity/ascension/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId }),
    });
    return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
  } finally {
    listening.close();
  }
}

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
