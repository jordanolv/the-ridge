import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import overlayRoute from './overlay.route';
import { VoicePresenceHub } from '../../features/overlay/services/voice-presence.hub';
import { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import type { OverlayCards, VoicePresence } from '../../features/overlay/overlay.types';
import type { BotClient } from '../../bot/client';
import { authHarness, memberSession } from '../../features/overlay/testing/overlay-auth-fakes';

process.env.WEB_JWT_SECRET = 'secret-de-test';

const presence = (...names: string[]): VoicePresence => ({
  total: names.length,
  channels: names.length ? [{ name: 'Salon Chill', members: names.map(name => ({ name, avatar: null })) }] : [],
  updatedAt: '2026-12-17T20:00:00.000Z',
});

let state = presence('Joon');
const hub = new VoicePresenceHub(() => state, 5);
const avatars = new OverlayAvatars(async url => (url.endsWith('joon.png') ? Buffer.from('png-joon') : null));
const cards: OverlayCards = {
  leaderboard: { status: 'ok', data: { period: 'Cette semaine', entries: [{ rank: 1, name: 'Joon', avatar: null, points: 900 }] } },
  rocketLeague: { status: 'disabled' },
  nextParty: { status: 'ok', data: { party: null } },
  challenges: { status: 'error' },
  games: { status: 'ok', data: { games: [] } },
  updatedAt: '2026-12-17T20:00:00.000Z',
};
let cardLoads = 0;
let cardsFail = false;
const loadCards = async () => {
  cardLoads++;
  if (cardsFail) throw new Error('db');
  return cards;
};
const adminToken = jwt.sign({ admin: true }, 'secret-de-test');
const overlayToken = jwt.sign({ scope: 'overlay:read' }, 'secret-de-test');

const h = authHarness();
h.clock.now = new Date();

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
    async ended(): Promise<boolean> {
      reader ??= (await ready).body!.getReader();
      for (;;) {
        const { done } = await reader.read();
        if (done) return true;
      }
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
  app.use(
    overlayRoute({} as BotClient, h.auth, {
      hub,
      avatars,
      cards: loadCards,
      limits: { pingMs: 20, lifetimeMs: 60_000, maxStreams: 2, maxStreamsPerMember: 1 },
    }),
  );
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

  state = { ...presence('Joon'), channels: [{ name: 'Salon Duo', members: [{ name: 'Joon', avatar: null }] }] };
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

test('les cartes se lisent avec le jeton overlay, à la demande, et une panne répond 503', async () => {
  assert.equal((await get('/api/overlay/cards')).status, 401);
  assert.equal((await get('/api/overlay/cards', adminToken)).status, 401);
  const before = cardLoads;
  const ok = await get('/api/overlay/cards', overlayToken);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, cards);
  assert.equal(cardLoads, before + 1);

  cardsFail = true;
  const down = await get('/api/overlay/cards', overlayToken);
  cardsFail = false;
  assert.equal(down.status, 503);
});

test('les avatars passent par le bot, seulement pour une clé qu\'il a émise', async () => {
  const key = avatars.keyFor('https://cdn.discordapp.com/avatars/1/joon.png')!;
  const fetchAvatar = (k: string, token?: string) =>
    fetch(`${base}/api/overlay/avatar/${k}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  assert.equal((await fetchAvatar(key)).status, 401);
  const ok = await fetchAvatar(key, overlayToken);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await ok.arrayBuffer()).toString(), 'png-joon');
  assert.equal((await fetchAvatar('B'.repeat(22), overlayToken)).status, 404);
  assert.equal((await fetchAvatar(avatars.keyFor('https://cdn.discordapp.com/avatars/2/autre.png')!, overlayToken)).status, 404);
});

const fetchAvatar = (key: string, token?: string) =>
  fetch(`${base}/api/overlay/avatar/${key}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

test('connecté avec Discord, le jeton membre lit exactement les mêmes données publiques que le jeton partagé', async () => {
  state = presence('Joon');
  const { token } = await memberSession(h, 'membre-a');
  for (const path of ['/api/overlay/voice', '/api/overlay/cards']) {
    const mine = await get(path, token);
    assert.equal(mine.status, 200, path);
    assert.deepEqual(mine.body, (await get(path, overlayToken)).body, path);
  }
  const key = avatars.keyFor('https://cdn.discordapp.com/avatars/1/joon.png')!;
  assert.equal((await fetchAvatar(key, token)).status, 200);

  const stream = openStream(token, '?view=count');
  assert.equal((await stream.response).status, 200);
  await stream.until('event: presence');
  stream.close();
});

test('jeton membre révoqué, membre parti ou session inconnue : refusé partout', async () => {
  const key = avatars.keyFor('https://cdn.discordapp.com/avatars/1/joon.png')!;
  const refusedEverywhere = async (token: string, label: string) => {
    assert.equal((await get('/api/overlay/voice', token)).status, 401, label);
    assert.equal((await get('/api/overlay/cards', token)).status, 401, label);
    assert.equal((await fetchAvatar(key, token)).status, 401, label);
    assert.equal((await openStream(token).response).status, 401, label);
  };

  const revoked = await memberSession(h, 'membre-b');
  assert.equal((await get('/api/overlay/voice', revoked.token)).status, 200);
  await h.auth.revokeSession(revoked.sessionId);
  await refusedEverywhere(revoked.token, 'révoqué');

  const departed = await memberSession(h, 'membre-c');
  assert.equal((await get('/api/overlay/cards', departed.token)).status, 200);
  await h.auth.revokeMember('membre-c');
  await refusedEverywhere(departed.token, 'parti du serveur');

  await refusedEverywhere(jwt.sign({ scope: 'overlay:member', sub: 'membre-d', jti: 'inconnue' }, 'secret-de-test'), 'session inconnue');
  const forged = jwt.sign({ scope: 'overlay:member', sub: 'membre-e', jti: (await memberSession(h, 'membre-e')).sessionId }, 'autre-secret');
  await refusedEverywhere(forged, 'mauvaise signature');
});

test('la révocation coupe le flux vocal ouvert de cette session, pas celui des autres', async () => {
  const kept = await memberSession(h, 'membre-f');
  const cut = await memberSession(h, 'membre-g');
  const keptStream = openStream(kept.token, '?view=count');
  const cutStream = openStream(cut.token, '?view=count');
  await Promise.all([keptStream.until('event: presence'), cutStream.until('event: presence')]);

  await h.auth.revokeSession(cut.sessionId);
  assert.equal(await cutStream.ended(), true);
  await keptStream.until(': ping');

  await h.auth.revokeMember('membre-f');
  assert.equal(await keptStream.ended(), true);
});

test('un membre ne peut pas occuper tous les flux à lui seul', async () => {
  const { token } = await memberSession(h, 'membre-h');
  const first = openStream(token, '?view=count');
  await first.until('event: presence');
  assert.equal((await openStream(token).response).status, 503);
  first.close();
  await new Promise(resolve => setTimeout(resolve, 30));
  const again = openStream(token);
  assert.equal((await again.response).status, 200);
  again.close();
});

test('le jeton membre ne donne aucun accès admin', async () => {
  const { token } = await memberSession(h, 'membre-i');
  const res = await fetch(base + '/api/admin/overlay/token', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 401);
});

test('base injoignable pendant la vérification : 503, jamais 401 (l overlay déconnecterait le membre)', async () => {
  const { token, sessionId } = await memberSession(h, 'membre-j');
  h.sessions.unreachable = true;
  try {
    const verify = await h.auth.authenticate(jwt.sign({ scope: 'overlay:member', sub: 'membre-j', jti: sessionId }, 'secret-de-test')).catch(() => 'throw');
    assert.equal(verify, 'throw');
    assert.equal((await get('/api/overlay/cards', token)).status, 503);
    assert.equal((await openStream(token).response).status, 503);
  } finally {
    h.sessions.unreachable = false;
  }
  assert.equal((await get('/api/overlay/cards', token)).status, 200);
});

function gate() {
  let open!: () => void;
  const opened = new Promise<void>(resolve => (open = resolve));
  return { opened, open };
}

test('révocation en cours d écriture en base : plus aucune requête ni flux accepté pour cette session', async () => {
  const { token, sessionId } = await memberSession(h, 'membre-k');
  assert.equal((await get('/api/overlay/cards', token)).status, 200);
  const write = gate();
  const revoke = h.sessions.revoke.bind(h.sessions);
  h.sessions.revoke = async (id, at) => {
    await write.opened;
    return revoke(id, at);
  };
  const pending = h.auth.revokeSession(sessionId);
  try {
    assert.equal((await get('/api/overlay/cards', token)).status, 401);
    assert.equal((await openStream(token).response).status, 401);
  } finally {
    write.open();
    h.sessions.revoke = revoke;
  }
  assert.equal(await pending, true);
});

for (const [label, end] of [
  ['révocation', (sessionId: string) => h.auth.revokeSession(sessionId)],
  ['départ du serveur', () => h.auth.revokeMember('membre-l')],
] as const) {
  test(`session lue encore valide juste avant une ${label} : le flux est refusé`, async () => {
    const { token, sessionId } = await memberSession(h, 'membre-l');
    const read = gate();
    const resume = gate();
    const find = h.sessions.find.bind(h.sessions);
    h.sessions.find = async id => {
      const found = await find(id);
      read.open();
      await resume.opened;
      return found;
    };
    const stream = openStream(token, '?view=count');
    await read.opened;
    h.sessions.find = find;
    await end(sessionId);
    resume.open();
    assert.equal((await stream.response).status, 401);
  });
}
