import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import overlayRoute from './overlay.route';
import overlayMemberRoute from './overlay-member.route';
import { VoicePresenceHub } from '../../features/overlay/services/voice-presence.hub';
import { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import type { OverlayCards, OverlayProfile } from '../../features/overlay/overlay.types';
import type { BotClient } from '../../bot/client';
import { TEST_SECRET, authHarness, pkcePair } from '../../features/overlay/testing/overlay-auth-fakes';

process.env.WEB_JWT_SECRET = TEST_SECRET;

const h = authHarness();
h.discord.user('code-a', 'a', 'Alpha');
h.discord.user('code-b', 'b', 'Bravo');

const profileRequests: string[] = [];
const profileOf = async (discordId: string): Promise<OverlayProfile> => {
  profileRequests.push(discordId);
  return {
    member: { name: `membre-${discordId}`, avatar: null },
    level: { status: 'ok', data: { progress: { level: 3, xp: 40, xpRequired: 145, percent: 0.28 } } },
    rocketLeague: { status: 'disabled' },
    challenges: { status: 'ok', data: { challenges: [] } },
    tournaments: { status: 'disabled' },
    updatedAt: '2026-12-17T20:00:00.000Z',
  };
};

const cards: OverlayCards = {
  leaderboard: { status: 'disabled' },
  rocketLeague: { status: 'disabled' },
  nextParty: { status: 'disabled' },
  challenges: { status: 'disabled' },
  games: { status: 'disabled' },
  updatedAt: '2026-12-17T20:00:00.000Z',
};

const adminToken = jwt.sign({ admin: true }, TEST_SECRET);
const readToken = jwt.sign({ scope: 'overlay:read' }, TEST_SECRET);
const CALLBACK_LIMIT = 12;

let server: Server;
let base: string;

before(async () => {
  const app = express();
  app.use(express.json());
  const client = {} as BotClient;
  const avatars = new OverlayAvatars(async () => null);
  app.use(overlayRoute(client, h.auth, { avatars, hub: new VoicePresenceHub(() => ({ total: 0, channels: [], updatedAt: '' }), 5), cards: async () => cards }));
  app.use(
    overlayMemberRoute(client, avatars, {
      auth: h.auth,
      profile: profileOf,
      secureCookie: () => true,
      limits: {
        start: { limit: 50, windowMs: 60_000 },
        callback: { limit: CALLBACK_LIMIT, windowMs: 60_000 },
        redeem: { limit: 50, windowMs: 60_000 },
      },
    }),
  );
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

const call = (path: string, init: RequestInit & { token?: string } = {}) =>
  fetch(base + path, {
    ...init,
    redirect: 'manual',
    headers: { ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });

async function browserLogin(code: string) {
  const { verifier, challenge } = pkcePair();
  const start = await call(`/api/overlay/auth/start?port=51234&challenge=${challenge}`);
  const cookie = start.headers.get('set-cookie')!.split(';')[0];
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const callback = await call(`/api/overlay/auth/callback?code=${code}&state=${encodeURIComponent(state)}`, { headers: { Cookie: cookie } });
  return { start, callback, verifier };
}

async function memberToken(code: string): Promise<string> {
  const { callback, verifier } = await browserLogin(code);
  const ticket = new URL(callback.headers.get('location')!).searchParams.get('ticket');
  const redeem = await call('/api/overlay/auth/redeem', { method: 'POST', body: JSON.stringify({ ticket, verifier }) });
  assert.equal(redeem.status, 200);
  return ((await redeem.json()) as { token: string }).token;
}

test('parcours navigateur : cookie anti-CSRF posé, retour sur le port loopback, ticket échangé contre le jeton', async () => {
  const { start, callback, verifier } = await browserLogin('code-a');
  assert.equal(start.status, 302);
  assert.match(start.headers.get('location')!, /^https:\/\/discord\.com\/oauth2\/authorize\?/);
  const cookie = start.headers.get('set-cookie')!;
  for (const flag of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Path=/api/overlay/auth', 'Max-Age=600']) assert.ok(cookie.includes(flag), flag);

  assert.equal(callback.status, 302);
  const loopback = new URL(callback.headers.get('location')!);
  assert.equal(loopback.origin, 'http://127.0.0.1:51234');
  assert.equal(callback.headers.get('referrer-policy'), 'no-referrer');
  assert.match(callback.headers.get('set-cookie')!, /Max-Age=0/);

  const redeem = await call('/api/overlay/auth/redeem', { method: 'POST', body: JSON.stringify({ ticket: loopback.searchParams.get('ticket'), verifier }) });
  const body = (await redeem.json()) as { token: string; name: string; expiresAt: string };
  assert.equal(body.name, 'Alpha');
  assert.equal(redeem.headers.get('cache-control'), 'no-store');
});

test('callback sans cookie ou state invalide : page d erreur, aucune redirection, aucun appel Discord', async () => {
  const before = h.discord.exchanged.length;
  const { challenge } = pkcePair();
  const start = await call(`/api/overlay/auth/start?port=51234&challenge=${challenge}`);
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const noCookie = await call(`/api/overlay/auth/callback?code=code-a&state=${encodeURIComponent(state)}`);
  assert.equal(noCookie.status, 400);
  assert.equal(noCookie.headers.get('location'), null);
  const forged = await call(`/api/overlay/auth/callback?code=code-a&state=faux`, { headers: { Cookie: 'ridge_overlay_login=x' } });
  assert.equal(forged.status, 400);
  assert.equal(h.discord.exchanged.length, before);
  assert.equal((await call('/api/overlay/auth/start?port=22&challenge=x')).status, 400);
});

test('/api/overlay/me ne renvoie que le membre du jeton', async () => {
  const tokenA = await memberToken('code-a');
  const tokenB = await memberToken('code-b');
  profileRequests.length = 0;
  const mine = await call('/api/overlay/me?discordId=b', { token: tokenA });
  assert.equal(mine.status, 200);
  assert.equal(((await mine.json()) as OverlayProfile).member.name, 'membre-a');
  await call('/api/overlay/me', { token: tokenB });
  assert.deepEqual(profileRequests, ['a', 'b']);
});

test('portées séparées : jeton membre refusé par l admin, accepté sur les cartes publiques ; jeton partagé refusé par /me', async () => {
  const token = await memberToken('code-a');
  for (const [method, path] of [['POST', '/api/admin/overlay/token'], ['GET', '/api/admin/overlay/sessions'], ['POST', '/api/admin/overlay/sessions/x/revoke']]) {
    assert.equal((await call(path, { method, token })).status, 401, path);
  }
  assert.equal((await call('/api/overlay/cards', { token })).status, 200);
  assert.equal((await call('/api/overlay/cards', { token: readToken })).status, 200);
  assert.equal((await call('/api/overlay/me', { token: readToken })).status, 401);
  assert.equal((await call('/api/overlay/me', { token: adminToken })).status, 401);
  assert.equal((await call('/api/overlay/me')).status, 401);
});

test('déconnexion depuis l overlay et révocation depuis le dashboard', async () => {
  const token = await memberToken('code-a');
  assert.equal((await call('/api/overlay/auth/logout', { method: 'POST', token })).status, 204);
  assert.equal((await call('/api/overlay/me', { token })).status, 401);

  const other = await memberToken('code-b');
  const sessions = (await (await call('/api/admin/overlay/sessions', { token: adminToken })).json()) as { sessionId: string; discordId: string }[];
  const { jti } = jwt.decode(other) as { jti: string };
  const session = sessions.find(entry => entry.sessionId === jti && entry.discordId === 'b');
  assert.ok(session);
  const revoke = await call(`/api/admin/overlay/sessions/${session.sessionId}/revoke`, { method: 'POST', token: adminToken });
  assert.deepEqual(await revoke.json(), { revoked: true });
  assert.equal((await call('/api/overlay/me', { token: other })).status, 401);
});

test('déconnexion non écrite en base : 503, la session reste et peut être révoquée au nouvel essai', async () => {
  const token = await memberToken('code-a');
  const revoke = h.sessions.revoke.bind(h.sessions);
  h.sessions.revoke = async () => {
    throw new Error('mongo indisponible');
  };
  assert.equal((await call('/api/overlay/auth/logout', { method: 'POST', token })).status, 503);
  h.sessions.revoke = revoke;
  assert.equal((await call('/api/overlay/me', { token })).status, 200);
  assert.equal((await call('/api/overlay/auth/logout', { method: 'POST', token })).status, 204);
  assert.equal((await call('/api/overlay/me', { token })).status, 401);
});

test('le callback est plafonné : au-delà, 429 avec Retry-After', async () => {
  let status = 0;
  let retryAfter: string | null = null;
  for (let attempt = 0; attempt <= CALLBACK_LIMIT && status !== 429; attempt++) {
    const response = await call('/api/overlay/auth/callback?state=x');
    status = response.status;
    retryAfter = response.headers.get('retry-after');
  }
  assert.equal(status, 429);
  assert.ok(Number(retryAfter) > 0);
});
