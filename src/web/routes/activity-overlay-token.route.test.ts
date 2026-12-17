import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import activityRoute from './activity.route';
import type { BotClient } from '../../bot/client';
import { authHarness, memberSession } from '../../features/overlay/testing/overlay-auth-fakes';

const discordCalls: string[] = [];
const realFetch = globalThis.fetch;
let server: Server;
let base: string;

before(async () => {
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://discord.com/')) {
      discordCalls.push(url);
      return new Response('{"message":"401: Unauthorized"}', { status: 401 });
    }
    return realFetch(input, init);
  };
  const app = express();
  app.use(activityRoute({} as BotClient));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

test('un jeton de session overlay n ouvre pas l API de l Activity', async () => {
  const h = authHarness();
  const { token } = await memberSession(h, 'membre-a');
  for (const path of ['/api/activity/home', '/api/activity/stats', '/api/activity/packs']) {
    const res = await realFetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 401, path);
  }
  assert.ok(discordCalls.every(url => url.endsWith('/users/@me')));
});
