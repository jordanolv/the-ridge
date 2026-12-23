import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, GUILD, MEMBER, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import profileEndpoints from './profile.endpoints';

stubDiscordIdentity();
process.env.GUILD_ID = GUILD;

test('la fiche d’un membre exige une session Discord', async () => {
  const app = express();
  const router = express.Router();
  profileEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  try {
    const response = await realFetch(`http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/activity/members/${MEMBER}/profile`);
    assert.equal(response.status, 401);
  } finally {
    listening.close();
  }
});
