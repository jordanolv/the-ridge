import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { BotClient } from '../../../bot/client';
import { CONFIGURED_ADMIN, fakeActivityClient, GUILD, realFetch, STRANGER, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { CHANNEL_A } from '../../../features/refuge/testing/refuge-fakes';
import { HUB_CHANNEL } from '../../../features/games-hub/testing/games-hub-fakes';
import { DEFAULT_GAMES_HUB_SETTINGS } from '../../../features/games-hub/games-hub.types';
import refugeRoute from '../refuge.route';
import { mountActivityAdmin } from './admin.endpoints';
import type { ActivityAdminServices } from './admin/activity-admin-services';
import { fakeActivityAdminServices } from './admin/testing/admin-services-fakes';

stubDiscordIdentity();

const PRIME_TOKEN = 'prime-secret-ne-doit-jamais-sortir';
const savedEnv = Object.fromEntries(['GUILD_ID', 'OWNER_DISCORD_ID', 'ADMIN_USER_IDS', 'PRIME_API_TOKEN', 'WEB_JWT_SECRET'].map(key => [key, process.env[key]]));

const guild = fakeActivityClient.guilds.cache.get(GUILD) as unknown as { members: { cache: Map<string, { displayName: string }> } };
guild.members.cache.set('alice', { displayName: 'Alice' });
const client = { ...fakeActivityClient, users: { cache: new Map() }, channels: { cache: new Map() } } as unknown as BotClient;

const DAILY_ROUTES: [string, string][] = [
  ['GET', '/api/activity/admin/guild/meta'],
  ['POST', '/api/activity/admin/guild/channels'],
  ['GET', '/api/activity/admin/refuge/config'],
  ['PUT', '/api/activity/admin/refuge/config'],
  ['POST', '/api/activity/admin/refuge/panel/publish'],
  ['DELETE', '/api/activity/admin/refuge/panel'],
  ['GET', '/api/activity/admin/games-hub/config'],
  ['PUT', '/api/activity/admin/games-hub/config'],
  ['POST', '/api/activity/admin/games-hub/panel/publish'],
  ['POST', '/api/activity/admin/games-hub/clean'],
  ['GET', '/api/activity/admin/challenges'],
  ['POST', '/api/activity/admin/challenges'],
  ['POST', '/api/activity/admin/challenges/preview'],
  ['GET', '/api/activity/admin/challenges/x'],
  ['PUT', '/api/activity/admin/challenges/x'],
  ['DELETE', '/api/activity/admin/challenges/x'],
  ['POST', '/api/activity/admin/challenges/x/changes'],
  ['POST', '/api/activity/admin/challenges/x/publish'],
  ['POST', '/api/activity/admin/challenges/x/close'],
  ['POST', '/api/activity/admin/challenges/x/resync'],
  ['POST', '/api/activity/admin/challenges/x/rewards/y/resolve'],
  ['POST', '/api/activity/admin/challenges/proofs/x/review'],
  ['GET', '/api/activity/admin/rocket-league'],
  ['GET', '/api/activity/admin/rocket-league/settings'],
  ['PUT', '/api/activity/admin/rocket-league/settings'],
  ['GET', '/api/activity/admin/rocket-league/forums/x/posts'],
  ['POST', '/api/activity/admin/rocket-league/forums/x/posts'],
  ['POST', '/api/activity/admin/rocket-league/shop/publish'],
  ['POST', '/api/activity/admin/rocket-league/test/announce'],
  ['POST', '/api/activity/admin/rocket-league/podium/test'],
  ['POST', '/api/activity/admin/rocket-league/ranks/sync-roles'],
];

let services: ActivityAdminServices;
let server: Server;
let base: string;

async function call(method: string, path: string, token?: string, body?: unknown) {
  const response = await realFetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  return { status: response.status, cache: response.headers.get('cache-control'), raw, body: raw ? JSON.parse(raw) : null };
}

const asAdmin = (method: string, path: string, body?: unknown) => call(method, path, 'jeton-ada', body);

before(async () => {
  Object.assign(process.env, { GUILD_ID: GUILD, OWNER_DISCORD_ID: STRANGER, ADMIN_USER_IDS: CONFIGURED_ADMIN, PRIME_API_TOKEN: PRIME_TOKEN, WEB_JWT_SECRET: 'secret-de-test' });
  services = fakeActivityAdminServices();
  const app = express();
  app.use(express.json());
  const router = express.Router();
  mountActivityAdmin(router, { client, services });
  app.use(router);
  app.use(refugeRoute(client, services.refuge));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('Refuge, Salon Jeux, Challenges, Rocket League : 401 sans session Discord valide', async () => {
  for (const [method, path] of DAILY_ROUTES) {
    for (const token of [undefined, 'jeton-bidon']) {
      const response = await call(method, path, token, method === 'GET' ? undefined : {});
      assert.equal(response.status, 401, `${method} ${path}`);
      assert.equal(response.cache, 'no-store');
    }
  }
});

test('Refuge, Salon Jeux, Challenges, Rocket League : 403 pour un membre standard ou hors serveur', async () => {
  for (const [method, path] of DAILY_ROUTES) {
    for (const token of ['jeton-bob', 'jeton-intrus', 'jeton-etranger']) {
      const response = await call(method, path, token, method === 'GET' ? undefined : {});
      assert.equal(response.status, 403, `${method} ${path} (${token})`);
      assert.equal(response.cache, 'no-store');
      assert.deepEqual(Object.keys(response.body), ['error']);
    }
  }
});

test('les lectures admin répondent 200 en no-store aux admins Discord et configurés', async () => {
  const reads = DAILY_ROUTES.filter(([method, path]) => method === 'GET' && !path.includes('/x'));
  for (const token of ['jeton-ada', 'jeton-gerant', 'jeton-configure']) {
    for (const [, path] of reads) {
      const response = await call('GET', path, token);
      assert.equal(response.status, 200, `${path} (${token})`);
      assert.equal(response.cache, 'no-store');
    }
  }
});

test('aucune réponse ne laisse passer le jeton Prime ni un autre secret, même en erreur', async () => {
  const secrets = [PRIME_TOKEN, 'secret-de-test'];
  for (const [method, path] of DAILY_ROUTES) {
    const response = await asAdmin(method, path, method === 'GET' ? undefined : {});
    for (const secret of secrets) assert.ok(!response.raw.includes(secret), `${method} ${path} expose un secret`);
    assert.ok(!/token"\s*:\s*"/i.test(response.raw), `${method} ${path} renvoie un champ token en clair`);
  }
  const overview = await asAdmin('GET', '/api/activity/admin/rocket-league');
  assert.equal(overview.body.tokenConfigured, true);
});

test('le Refuge de l’Activity sert exactement la même logique que le dashboard web', async () => {
  const webToken = jwt.sign({ admin: true }, 'secret-de-test');
  const web = await call('GET', '/api/refuge/config', webToken);
  const activity = await asAdmin('GET', '/api/activity/admin/refuge/config');
  assert.equal(web.status, 200);
  assert.deepEqual(activity.body, web.body);

  const saved = await asAdmin('PUT', '/api/activity/admin/refuge/config', { panelChannelId: CHANNEL_A, contextualButtonsEnabled: false });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.config.contextualButtonsEnabled, false);
  assert.deepEqual(saved.body.panelSync, { outcome: 'none' });
  assert.equal((await call('GET', '/api/refuge/config', webToken)).body.config.contextualButtonsEnabled, false);

  const unknownChannel = await asAdmin('PUT', '/api/activity/admin/refuge/config', { panelChannelId: '999999999999999990' });
  assert.equal(unknownChannel.status, 400);
  assert.match(unknownChannel.body.error, /Salon introuvable/);

  const published = await asAdmin('POST', '/api/activity/admin/refuge/panel/publish');
  assert.equal(published.status, 200);
  assert.equal(published.body.outcome, 'created');
  assert.equal(published.body.panel.published, true);

  const removed = await asAdmin('DELETE', '/api/activity/admin/refuge/panel');
  assert.equal(removed.body.removed, true);
  assert.equal(removed.body.panel.published, false);
});

test('Salon Jeux : choix du salon, publication du panneau et nettoyage immédiat', async () => {
  const unknown = await asAdmin('PUT', '/api/activity/admin/games-hub/config', { channelId: '999999999999999990' });
  assert.equal(unknown.status, 400);

  const saved = await asAdmin('PUT', '/api/activity/admin/games-hub/config', { channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.config, { ...DEFAULT_GAMES_HUB_SETTINGS, channelId: HUB_CHANNEL, midnightCleanupEnabled: false });

  const published = await asAdmin('POST', '/api/activity/admin/games-hub/panel/publish');
  assert.equal(published.body.outcome, 'created');
  assert.equal(published.body.panel.published, true);

  const cleaned = await asAdmin('POST', '/api/activity/admin/games-hub/clean');
  assert.equal(cleaned.status, 200);
  assert.equal(typeof cleaned.body.summary, 'string');
  assert.equal(cleaned.body.cleanup.stoppedBy, null);
});

test('Challenges : création, publication et modération des preuves depuis l’Activity', async () => {
  const created = await asAdmin('POST', '/api/activity/admin/challenges', { title: 'Relais vitesse', rules: 'Radar visible.' });
  assert.equal(created.status, 200);
  const id = created.body.id;
  const published = await asAdmin('POST', `/api/activity/admin/challenges/${id}/publish`);
  assert.equal(published.body.status, 'published');

  await services.challenges().review.submit({
    threadId: published.body.discord.threadId,
    messageId: '1300000000000000001',
    authorId: 'alice',
    postedAt: new Date('2026-12-14T11:00:00Z'),
    attachments: [{ url: 'u', name: 'run.mp4', contentType: 'video/mp4' }],
  });
  const details = await asAdmin('GET', `/api/activity/admin/challenges/${id}`);
  assert.equal(details.body.queue.length, 1);
  assert.equal(details.body.queue[0].userName, 'Alice');
  const proofId = details.body.queue[0].id;

  assert.equal((await asAdmin('POST', `/api/activity/admin/challenges/proofs/${proofId}/review`, { action: 'supprimer' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/challenges/proofs/inconnue/review', { action: 'validate' })).status, 409);

  const validated = await asAdmin('POST', `/api/activity/admin/challenges/proofs/${proofId}/review`, { action: 'validate' });
  assert.equal(validated.status, 200, validated.raw);
  assert.equal(validated.body.ok, true);
  const again = await asAdmin('POST', `/api/activity/admin/challenges/proofs/${proofId}/review`, { action: 'refuse' });
  assert.equal(again.status, 409);
  assert.match(again.body.error, /déjà été traitée/);

  const after = await asAdmin('GET', `/api/activity/admin/challenges/${id}`);
  assert.equal(after.body.queue.length, 0);
  assert.equal(after.body.recentProofs[0].status, 'validated');
  assert.equal(after.body.recentProofs[0].reviewerId, 'ada');

  const closed = await asAdmin('POST', `/api/activity/admin/challenges/${id}/close`);
  assert.equal(closed.body.status, 'closed');
});

test('Rocket League : réglages relus après enregistrement, refus explicite, actions manuelles', async () => {
  const saved = await asAdmin('PUT', '/api/activity/admin/rocket-league/settings', { shopPostTime: '20:30', enabled: false });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.shopPostTime, '20:30');
  assert.equal(saved.body.enabled, false);

  const refused = await asAdmin('PUT', '/api/activity/admin/rocket-league/settings', { shopPostTime: 'pas-une-heure' });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.error, 'Heure invalide');

  assert.deepEqual((await asAdmin('POST', '/api/activity/admin/rocket-league/shop/publish')).body, { ok: true });
  assert.equal((await asAdmin('POST', '/api/activity/admin/rocket-league/test/announce')).body.title, '[TEST] 2v2 Soccar');
  assert.equal((await asAdmin('POST', '/api/activity/admin/rocket-league/podium/test')).body.participants, 3);
  assert.equal((await asAdmin('POST', '/api/activity/admin/rocket-league/ranks/sync-roles')).body.changed, 1);
  const post = await asAdmin('POST', '/api/activity/admin/rocket-league/forums/444444444444444444/posts', { title: 'Tournois' });
  assert.equal(post.body.name, 'Tournois');
});
