import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import challengesRoute from './challenges.route';
import { createChallengeServices } from '../../features/challenges/services/challenge.services';
import { FakeDiscord, FakeWallet, MemoryChallenges, MemoryProofs } from '../../features/challenges/testing/challenge-fakes';
import type { BotClient } from '../../bot/client';

process.env.WEB_JWT_SECRET = 'secret-de-test';
process.env.GUILD_ID = 'guild1';

const discord = new FakeDiscord();
const services = createChallengeServices({
  challenges: new MemoryChallenges(),
  proofs: new MemoryProofs(),
  discord,
  wallet: new FakeWallet(),
  log: async () => {},
  now: () => new Date('2026-12-14T11:00:00Z'),
});
const names = new Map([['alice', { displayName: 'Alice' }]]);
const client = {
  guilds: { cache: new Map([['guild1', { members: { cache: names } }]]) },
  users: { cache: new Map() },
  channels: { cache: new Map() },
} as unknown as BotClient;

let server: Server;
let base: string;
const token = jwt.sign({ admin: true }, 'secret-de-test');

async function call(method: string, path: string, body?: unknown, auth = true) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as any };
}

before(async () => {
  const app = express();
  app.use(express.json());
  app.use(challengesRoute(client, () => services));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => { server.close(); });

test('toutes les routes challenges exigent le jeton admin', async () => {
  for (const [method, path] of [['GET', '/api/admin/challenges'], ['POST', '/api/admin/challenges'], ['POST', '/api/admin/challenges/x/publish'], ['POST', '/api/admin/challenges/x/changes']]) {
    const res = await call(method, path, method === 'POST' ? {} : undefined, false);
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('parcours dashboard : création, aperçu, publication, suivi', async () => {
  const listed = await call('GET', '/api/admin/challenges');
  assert.equal(listed.body.defaults.firstTarget, 80);

  const invalid = await call('POST', '/api/admin/challenges', { title: '', rewardAmount: 999 });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error, /Intitulé requis/);

  const preview = await call('POST', '/api/admin/challenges/preview', { title: 'Relais vitesse' });
  assert.equal(preview.status, 200);
  assert.match(preview.body.header.blocks.join('\n'), /80 km\/h/);

  const created = await call('POST', '/api/admin/challenges', { title: 'Relais vitesse', rules: 'Radar visible.' });
  assert.equal(created.status, 200);
  const id = created.body.id;
  assert.equal(created.body.status, 'draft');

  const published = await call('POST', `/api/admin/challenges/${id}/publish`);
  assert.equal(published.status, 200);
  assert.equal(published.body.status, 'published');
  const again = await call('POST', `/api/admin/challenges/${id}/publish`);
  assert.equal(again.status, 200, 'republier est sans effet');

  const locked = await call('PUT', `/api/admin/challenges/${id}`, { firstTarget: 120 });
  assert.equal(locked.status, 409);
  assert.match(locked.body.error, /Figés depuis la publication : première cible/);

  const changes = await call('POST', `/api/admin/challenges/${id}/changes`, { resetAfterMissedDays: 4, rewardAmount: 30 });
  assert.equal(changes.status, 200);
  assert.equal(changes.body.changes.length, 2);
  assert.match(changes.body.changes.join('\n'), /Remise à zéro : après 2 jours → 4 jours/);
  assert.equal((await call('POST', `/api/admin/challenges/${id}/changes`, { increment: 3 })).status, 409);
  assert.equal((await call('POST', '/api/admin/challenges/inconnu/changes', {})).status, 404);
  const edited = await call('PUT', `/api/admin/challenges/${id}`, { resetAfterMissedDays: 4, rewardAmount: 30 });
  assert.equal(edited.status, 200);
  assert.deepEqual([edited.body.resetAfterMissedDays, edited.body.rewardAmount], [4, 30]);

  await services.review.submit({
    threadId: published.body.discord.threadId, messageId: '1300000000000000001', authorId: 'alice',
    postedAt: new Date('2026-12-14T11:00:00Z'), attachments: [{ url: 'u', name: 'run.mp4', contentType: 'video/mp4' }],
  });
  const details = await call('GET', `/api/admin/challenges/${id}`);
  assert.equal(details.status, 200);
  assert.equal(details.body.queue.length, 1);
  assert.equal(details.body.queue[0].userName, 'Alice');
  assert.equal(details.body.queue[0].link, `https://discord.com/channels/guild1/${published.body.discord.threadId}/1300000000000000001`);

  const resolve = await call('POST', `/api/admin/challenges/${id}/rewards/inconnue/resolve`, { paid: true });
  assert.equal(resolve.status, 409);
  const remove = await call('DELETE', `/api/admin/challenges/${id}`);
  assert.equal(remove.status, 409);
  assert.equal((await call('GET', '/api/admin/challenges/inconnu')).status, 404);
});
