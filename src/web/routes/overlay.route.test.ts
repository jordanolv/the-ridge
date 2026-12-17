import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import overlayRoute from './overlay.route';
import { VoicePresenceHub } from '../../features/overlay/services/voice-presence.hub';
import type { VoicePresence } from '../../features/overlay/overlay.types';
import type { BotClient } from '../../bot/client';

process.env.WEB_JWT_SECRET = 'secret-de-test';

const presence = (...names: string[]): VoicePresence => ({
  total: names.length,
  channels: names.length ? [{ id: 'c1', name: 'Salon Chill', members: names.map(name => ({ id: name, name, avatarUrl: `https://cdn/${name}.png` })) }] : [],
  updatedAt: '2026-12-17T20:00:00.000Z',
});

let state = presence('Joon');
const hub = new VoicePresenceHub(() => state, 5);
const adminToken = jwt.sign({ admin: true }, 'secret-de-test');
const overlayToken = jwt.sign({ scope: 'overlay:read' }, 'secret-de-test');

let server: Server;
let base: string;

async function get(path: string, token?: string) {
  const res = await fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json() as any };
}

function openStream(token: string, query = '') {
  const abort = new AbortController();
  const ready = fetch(base + '/api/overlay/voice/stream' + query, { headers: { Authorization: `Bearer ${token}` }, signal: abort.signal });
  let buffer = '';
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const decoder = new TextDecoder();
  return {
    response: ready,
    async until(needle: string): Promise<string> {
      reader ??= (await ready).body!.getReader();
      while (!buffer.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`flux terminé avant « ${needle} »`);
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer;
    },
    close: () => abort.abort(),
  };
}

const presenceEvents = (raw: string) => raw
  .split('\n\n')
  .filter(block => block.startsWith('event: presence'))
  .map(block => JSON.parse(block.split('\ndata: ')[1]) as VoicePresence);

before(async () => {
  const app = express();
  app.use(overlayRoute({} as BotClient, hub, { pingMs: 20, lifetimeMs: 60_000, maxStreams: 2 }));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => { server.closeAllConnections(); server.close(); });

test('la présence vocale exige le jeton overlay, pas le jeton admin', async () => {
  assert.equal((await get('/api/overlay/voice')).status, 401);
  assert.equal((await get('/api/overlay/voice', adminToken)).status, 401);
  assert.equal((await get('/api/overlay/voice', jwt.sign({ scope: 'overlay:read' }, 'autre-secret'))).status, 401);
  assert.equal((await get('/api/overlay/voice', jwt.sign({ scope: 'overlay:read' }, 'secret-de-test', { expiresIn: -10 }))).status, 401);

  const ok = await get('/api/overlay/voice', overlayToken);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, presence('Joon'));
});

test('le jeton overlay ne donne aucun accès admin', async () => {
  const res = await fetch(base + '/api/admin/overlay/token', { method: 'POST', headers: { Authorization: `Bearer ${overlayToken}` } });
  assert.equal(res.status, 401);
});

test('le dashboard génère un jeton overlay accepté par la route, valable 180 jours', async () => {
  const res = await fetch(base + '/api/admin/overlay/token', { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(res.status, 200);
  const { token, expiresAt } = await res.json() as { token: string; expiresAt: string };
  const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000;
  assert.ok(days > 179 && days <= 180, `expire dans ${days} jours`);
  assert.equal((await get('/api/overlay/voice', token)).status, 200);
});

test('le flux envoie l\'état initial, chaque changement et des pings', async () => {
  state = presence('Joon');
  const stream = openStream(overlayToken);
  const response = await stream.response;
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);

  await stream.until('event: presence');
  state = presence('Joon', 'Nox');
  hub.changed();
  const raw = await stream.until('"total":2');
  await stream.until(': ping');
  stream.close();

  assert.deepEqual(presenceEvents(raw).map(p => p.total), [1, 2]);
});

test('la vue « count » n\'envoie que le total, et seulement quand il change', async () => {
  state = presence('Joon');
  const stream = openStream(overlayToken, '?view=count');
  await stream.until('event: presence');

  state = { ...presence('Joon'), channels: [{ id: 'c2', name: 'Salon Duo', members: [{ id: 'Joon', name: 'Joon', avatarUrl: '' }] }] };
  hub.changed();
  await new Promise(resolve => setTimeout(resolve, 30));
  state = presence('Joon', 'Nox');
  hub.changed();
  const raw = await stream.until('"total":2');
  stream.close();

  const events = presenceEvents(raw);
  assert.deepEqual(events.map(p => p.total), [1, 2]);
  assert.deepEqual(Object.keys(events[0]).sort(), ['total', 'updatedAt']);
});

test('au-delà du plafond de flux ouverts, refuse proprement', async () => {
  const opened = [openStream(overlayToken), openStream(overlayToken)];
  await Promise.all(opened.map(s => s.until('event: presence')));
  const third = openStream(overlayToken);
  assert.equal((await third.response).status, 503);
  opened.forEach(s => s.close());
});
