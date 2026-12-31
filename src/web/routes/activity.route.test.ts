import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, realFetch } from '../../features/activity/testing/activity-fakes';
import activityRoute, { type ActivityRouteDeps } from './activity.route';

async function server(deps: ActivityRouteDeps) {
  const app = express();
  app.use(express.json());
  app.use(activityRoute(fakeActivityClient, deps));
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;

  const exchange = async (body: unknown) => {
    const response = await realFetch(`${base}/api/activity/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  return { exchange, close: () => listening.close() };
}

test('POST /api/activity/token retourne le jeton et déclenche la journalisation du lancement', async () => {
  let resolveLog!: (token: string) => void;
  const waitLog = new Promise<string>(resolve => { resolveLog = resolve; });

  const { exchange, close } = await server({
    exchangeCode: async code => (code === 'valid-code' ? 'fresh-access-token' : null),
    logLaunch: async token => { resolveLog(token); },
  });

  try {
    const result = await exchange({ code: 'valid-code' });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { access_token: 'fresh-access-token' });
    assert.equal(await waitLog, 'fresh-access-token');
  } finally {
    close();
  }
});

test('POST /api/activity/token ne bloque jamais ni n’échoue si le log échoue ou reste en attente', async () => {
  const { exchange: exchangeThrowing, close: closeThrowing } = await server({
    exchangeCode: async () => 'token-err',
    logLaunch: async () => { throw new Error('log cassé'); },
  });

  const { exchange: exchangeSlow, close: closeSlow } = await server({
    exchangeCode: async () => 'token-slow',
    logLaunch: () => new Promise(() => {}),
  });

  try {
    const errResult = await exchangeThrowing({ code: 'ok' });
    assert.equal(errResult.status, 200);
    assert.deepEqual(errResult.body, { access_token: 'token-err' });

    const slowResult = await exchangeSlow({ code: 'ok' });
    assert.equal(slowResult.status, 200);
    assert.deepEqual(slowResult.body, { access_token: 'token-slow' });
  } finally {
    closeThrowing();
    closeSlow();
  }
});

test('POST /api/activity/token avec code invalide ou absent retourne 400 sans journaliser', async () => {
  let called = 0;
  const { exchange, close } = await server({
    exchangeCode: async () => null,
    logLaunch: async () => { called++; },
  });

  try {
    assert.equal((await exchange({ code: 'bad' })).status, 400);
    assert.equal((await exchange({})).status, 400);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(called, 0);
  } finally {
    close();
  }
});
