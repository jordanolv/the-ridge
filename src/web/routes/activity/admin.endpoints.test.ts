import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express, { Router } from 'express';
import UserModel from '../../../features/user/models/user.model';
import BotLogModel from '../../../shared/logs/bot-log.model';
import { CONFIGURED_ADMIN, fakeActivityClient, GUILD, realFetch, STRANGER, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { bannerFile } from '../../../shared/discord/banners';
import { mountActivityAdmin } from './admin.endpoints';
import { ACTIVITY_ADMIN_PREFIX, registerActivityAdminEndpoints } from './admin/activity-admin-endpoints';
import { fakeActivityAdminServices } from './admin/testing/admin-services-fakes';

stubDiscordIdentity();

const chain = <T>(rows: T[]) => ({ sort: () => chain(rows), limit: () => chain(rows), select: () => chain(rows), lean: async () => rows });

const LOG = { _id: 'log-1', createdAt: new Date('2026-12-20T10:00:00Z'), level: 'error', feature: 'activity', kind: 'app', title: 'Oups', message: 'Erreur pour <@ada>' };

const stubs: [object, string, unknown][] = [
  [UserModel, 'countDocuments', async () => 3],
  [UserModel, 'aggregate', async () => [{ _id: null, totalMsg: 10, voiceTime: 20, totalDailies: 2, activityPoints: 30 }]],
  [UserModel, 'find', () => chain([{ name: 'Ada', stats: { activityPoints: 30, totalMsg: 10, voiceTime: 20 } }])],
  [BotLogModel, 'countDocuments', async () => 1],
  [BotLogModel, 'find', () => chain([LOG])],
  [BotLogModel, 'distinct', async () => ['activity', null]],
];
const originals = stubs.map(([target, key]) => [target, key, (target as Record<string, unknown>)[key]] as const);
const savedEnv = { GUILD_ID: process.env.GUILD_ID, OWNER_DISCORD_ID: process.env.OWNER_DISCORD_ID, ADMIN_USER_IDS: process.env.ADMIN_USER_IDS };

before(() => {
  for (const [target, key, value] of stubs) (target as Record<string, unknown>)[key] = value;
  Object.assign(process.env, { GUILD_ID: GUILD, OWNER_DISCORD_ID: STRANGER, ADMIN_USER_IDS: CONFIGURED_ADMIN });
});

after(() => {
  for (const [target, key, value] of originals) (target as Record<string, unknown>)[key] = value;
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function adminRoutes(): { method: string; path: string }[] {
  const router = Router();
  registerActivityAdminEndpoints(router, { client: fakeActivityClient, services: fakeActivityAdminServices() });
  return router.stack
    .filter(layer => layer.route)
    .flatMap(layer =>
      Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods).map(method => ({
        method: method.toUpperCase(),
        path: `${ACTIVITY_ADMIN_PREFIX}${layer.route!.path.replace(/:(\w+)/g, 'x')}`,
      })),
    );
}

async function server() {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  mountActivityAdmin(router, { client: fakeActivityClient, services: fakeActivityAdminServices() });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const raw = (path: string, token: string) => realFetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const call = async (method: string, path: string, token?: string) => {
    const response = await realFetch(`${base}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json().catch(() => null) };
  };
  return { call, raw, close: () => listening.close() };
}

test('l’espace admin de l’Activity sert au moins la vue d’ensemble et les logs', () => {
  const paths = adminRoutes().map(route => `${route.method} ${route.path}`);
  assert.ok(paths.includes('GET /api/activity/admin/overview'));
  assert.ok(paths.includes('GET /api/activity/admin/logs'));
});

test('toutes les routes admin : 401 sans jeton ou jeton invalide, toujours en no-store', async () => {
  const { call, close } = await server();
  try {
    for (const { method, path } of adminRoutes()) {
      for (const token of [undefined, 'jeton-bidon']) {
        const response = await call(method, path, token);
        assert.equal(response.status, 401, `${method} ${path}`);
        assert.equal(response.cache, 'no-store');
      }
    }
  } finally {
    close();
  }
});

test('toutes les routes admin : 403 pour un membre standard, un compte hors serveur, même configuré', async () => {
  const { call, close } = await server();
  try {
    for (const { method, path } of adminRoutes()) {
      for (const token of ['jeton-bob', 'jeton-intrus', 'jeton-etranger']) {
        const response = await call(method, path, token);
        assert.equal(response.status, 403, `${method} ${path} (${token})`);
        assert.equal(response.cache, 'no-store');
        assert.deepEqual(Object.keys(response.body), ['error']);
      }
    }
    assert.equal((await call('GET', '/api/activity/admin/inconnue', 'jeton-bob')).status, 403);
  } finally {
    close();
  }
});

test('admin Discord, Gérer le serveur et identifiant configuré : 200 sur la vue d’ensemble', async () => {
  const { call, close } = await server();
  try {
    for (const token of ['jeton-ada', 'jeton-gerant', 'jeton-configure']) {
      const response = await call('GET', '/api/activity/admin/overview', token);
      assert.equal(response.status, 200, token);
      assert.equal(response.cache, 'no-store');
      assert.deepEqual(response.body.guild, { name: 'The Ridge', memberCount: 8 });
      assert.equal(response.body.userCount, 3);
      assert.deepEqual(response.body.totals, { totalMsg: 10, voiceTime: 20, totalDailies: 2, activityPoints: 30 });
      assert.equal(response.body.health.discord.pingMs, 42);
      assert.deepEqual(response.body.health.logs24h, { errors: 1, warnings: 1 });
    }
  } finally {
    close();
  }
});

test('les logs admin passent par la même requête que le dashboard web', async () => {
  const { call, close } = await server();
  try {
    const response = await call('GET', '/api/activity/admin/logs?level=error&limit=5', 'jeton-ada');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.filters, { features: ['activity'], kinds: ['activity'] });
    assert.equal(response.body.logs[0].id, 'log-1');
    assert.equal(response.body.logs[0].level, 'error');
  } finally {
    close();
  }
});

test('aucune réponse admin ne contient de secret de l’environnement', async () => {
  const secrets = { DISCORD_TOKEN: 'secret-bot-token', WEB_JWT_SECRET: 'secret-jwt', ADMIN_PASSWORD: 'secret-password', MONGO_URI: 'mongodb://secret', PRIME_API_TOKEN: 'secret-prime-token' };
  const saved = Object.fromEntries(Object.keys(secrets).map(key => [key, process.env[key]]));
  Object.assign(process.env, secrets);
  const { call, close } = await server();
  try {
    for (const { method, path } of adminRoutes()) {
      const raw = JSON.stringify((await call(method, path, 'jeton-ada')).body);
      for (const value of Object.values(secrets)) assert.ok(!raw.includes(value), `${path} expose ${value}`);
    }
  } finally {
    close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('cadeau de Noël : routes admin protégées, statut puis publication et retrait du message dédié', async () => {
  const paths = adminRoutes().map(route => `${route.method} ${route.path}`);
  for (const route of ['GET /api/activity/admin/christmas-gift', 'POST /api/activity/admin/christmas-gift/publish', 'DELETE /api/activity/admin/christmas-gift']) {
    assert.ok(paths.includes(route), route);
  }

  const { call, close } = await server();
  try {
    for (const [method, path] of [['GET', '/api/activity/admin/christmas-gift'], ['POST', '/api/activity/admin/christmas-gift/publish'], ['DELETE', '/api/activity/admin/christmas-gift']]) {
      assert.equal((await call(method, path)).status, 401, `${method} ${path}`);
      assert.equal((await call(method, path, 'jeton-bob')).status, 403, `${method} ${path}`);
    }

    const status = await call('GET', '/api/activity/admin/christmas-gift', 'jeton-ada');
    assert.equal(status.status, 200);
    assert.equal(status.body.phase, 'before');
    assert.equal(status.body.openings, 0);
    assert.equal(status.body.message.published, false);
    assert.equal(status.body.refugeChannel.name, 'le-refuge');

    const published = await call('POST', '/api/activity/admin/christmas-gift/publish', 'jeton-ada');
    assert.equal(published.body.outcome, 'created');
    assert.equal(published.body.message.published, true);
    assert.equal((await call('POST', '/api/activity/admin/christmas-gift/publish', 'jeton-ada')).body.outcome, 'updated');

    const removed = await call('DELETE', '/api/activity/admin/christmas-gift', 'jeton-ada');
    assert.equal(removed.body.removed, true);
    assert.equal(removed.body.message.published, false);
  } finally {
    close();
  }
});

test('aperçus Discord : les messages à bannière, la journée de l’Arène et leurs pièces jointes, servies à l’admin seulement', async () => {
  const { call, raw, close } = await server();
  try {
    const response = await call('GET', '/api/activity/admin/discord-previews', 'jeton-ada');
    assert.equal(response.status, 200);
    assert.equal(response.cache, 'no-store');
    const previews = response.body.previews as { id: string; messages: { attachments: { name: string; url: string }[] }[] }[];
    assert.deepEqual(previews.map(preview => preview.id), ['refuge', 'patchnotes', 'jeux', 'champions', 'arene', 'arene-journee', 'bienvenue', 'reglement', 'roles', 'gaming', 'annonce-photos', 'daily', 'leaderboard', 'aide']);

    const [attachment] = previews[0].messages[0].attachments;
    const image = await raw(attachment.url, 'jeton-ada');
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.equal(Buffer.from(await image.arrayBuffer()).length, bannerFile('refuge').data.length);
    assert.equal((await raw(attachment.url, 'jeton-bob')).status, 403);
    assert.equal((await raw('/api/activity/admin/discord-previews/refuge/attachments/inconnue.jpg', 'jeton-ada')).status, 404);
  } finally {
    close();
  }
});
