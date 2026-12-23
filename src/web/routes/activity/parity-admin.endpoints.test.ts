import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { CONFIGURED_ADMIN, fakeActivityClient, GUILD, realFetch, STRANGER, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { mountActivityAdmin } from './admin.endpoints';
import { FAKE_VOICE, fakeActivityAdminServices } from './admin/testing/admin-services-fakes';

stubDiscordIdentity();

const SECRETS = {
  DISCORD_TOKEN: 'secret-discord-bot-token',
  WEB_JWT_SECRET: 'secret-web-jwt-token',
  ADMIN_PASSWORD: 'secret-admin-password',
  MONGO_URI: 'mongodb://secret-mongo-uri',
  PRIME_API_TOKEN: 'secret-prime-api-token',
};

const savedEnv = Object.fromEntries(
  ['GUILD_ID', 'OWNER_DISCORD_ID', 'ADMIN_USER_IDS', ...Object.keys(SECRETS)].map((key) => [key, process.env[key]]),
);

const PARITY_ROUTES: [string, string][] = [
  ['GET', '/api/activity/admin/users'],
  ['GET', '/api/activity/admin/economy'],
  ['GET', '/api/activity/admin/payroll'],
  ['POST', '/api/activity/admin/payroll'],
  ['GET', '/api/activity/admin/payroll/preview'],
  ['GET', '/api/activity/admin/activity-roles'],
  ['POST', '/api/activity/admin/activity-roles'],
  ['POST', '/api/activity/admin/activity-roles/run'],
  ['GET', '/api/activity/admin/quiz'],
  ['POST', '/api/activity/admin/quiz/repost'],
  ['POST', '/api/activity/admin/quiz/reveal'],
  ['GET', '/api/activity/admin/quiz-reports'],
  ['POST', '/api/activity/admin/quiz-reports/bank%3Acapitale-australie/correct'],
  ['POST', '/api/activity/admin/quiz-reports/bank%3Acapitale-australie/disable'],
  ['POST', '/api/activity/admin/quiz-reports/bank%3Acapitale-australie/ignore'],
  ['GET', '/api/activity/admin/arcade'],
  ['POST', '/api/activity/admin/arcade/schedule/generate'],
  ['POST', '/api/activity/admin/arcade/recap/preview'],
  ['POST', '/api/activity/admin/arcade/bingo/spawn'],
  ['GET', '/api/activity/admin/arcade/bingo/attempts-repair'],
  ['POST', '/api/activity/admin/arcade/bingo/attempts-repair'],
  ['POST', '/api/activity/admin/arcade/juste-prix/spawn'],
  ['POST', '/api/activity/admin/arcade/avalanche/spawn'],
  ['POST', '/api/activity/admin/arcade/enigme/spawn'],
  ['POST', '/api/activity/admin/arcade/enigme/resolve'],
  ['POST', '/api/activity/admin/arcade/toggle-all'],
  ['POST', '/api/activity/admin/arcade/toggle'],
  ['GET', '/api/activity/admin/game-forum'],
  ['POST', '/api/activity/admin/game-forum/setup'],
  ['GET', '/api/activity/admin/peak-hunters'],
  ['POST', '/api/activity/admin/peak-hunters/toggle'],
  ['POST', '/api/activity/admin/peak-hunters/spawn'],
  ['POST', '/api/activity/admin/peak-hunters/give-expeditions'],
  ['GET', '/api/activity/admin/party'],
  ['POST', '/api/activity/admin/party/events'],
  ['POST', '/api/activity/admin/party/events/x/start'],
  ['POST', '/api/activity/admin/party/events/x/end'],
  ['POST', '/api/activity/admin/party/events/x/image'],
  ['DELETE', '/api/activity/admin/party/events/x'],
  ['GET', '/api/activity/admin/chat-gaming'],
  ['POST', '/api/activity/admin/chat-gaming/games'],
  ['PUT', '/api/activity/admin/chat-gaming/games/x'],
  ['DELETE', '/api/activity/admin/chat-gaming/games/x'],
  ['GET', '/api/activity/admin/personality-test'],
  ['POST', '/api/activity/admin/personality-test/launch'],
  ['POST', '/api/activity/admin/personality-test/close'],
  ['GET', '/api/activity/admin/config'],
  ['POST', '/api/activity/admin/config/general'],
  ['GET', '/api/activity/admin/voice'],
  ['POST', '/api/activity/admin/voice'],
  ['POST', '/api/activity/admin/voice/join-channels'],
  ['DELETE', '/api/activity/admin/voice/join-channels/x'],
];

let server: Server;
let base: string;

async function call(method: string, routePath: string, token?: string, body?: unknown) {
  const response = await realFetch(`${base}${routePath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  return { status: response.status, cache: response.headers.get('cache-control'), raw, body: raw ? JSON.parse(raw) : null };
}

const asAdmin = (method: string, routePath: string, body?: unknown) => call(method, routePath, 'jeton-ada', body);

before(async () => {
  Object.assign(process.env, { GUILD_ID: GUILD, OWNER_DISCORD_ID: STRANGER, ADMIN_USER_IDS: CONFIGURED_ADMIN, ...SECRETS });
  const app = express();
  app.use(express.json());
  const router = express.Router();
  mountActivityAdmin(router, { client: fakeActivityClient, services: fakeActivityAdminServices() });
  app.use(router);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('toutes les routes de parité admin : 401 sans session Discord valide, toujours en no-store', async () => {
  for (const [method, routePath] of PARITY_ROUTES) {
    for (const token of [undefined, 'jeton-bidon']) {
      const response = await call(method, routePath, token, method === 'GET' ? undefined : {});
      assert.equal(response.status, 401, `${method} ${routePath}`);
      assert.equal(response.cache, 'no-store');
    }
  }
});

test('toutes les routes de parité admin : 403 pour membre standard ou hors serveur', async () => {
  for (const [method, routePath] of PARITY_ROUTES) {
    for (const token of ['jeton-bob', 'jeton-intrus', 'jeton-etranger']) {
      const response = await call(method, routePath, token, method === 'GET' ? undefined : {});
      assert.equal(response.status, 403, `${method} ${routePath} (${token})`);
      assert.equal(response.cache, 'no-store');
      assert.deepEqual(Object.keys(response.body), ['error']);
    }
  }
});

test('les lectures de parité répondent 200 en no-store aux admins Discord et configurés', async () => {
  const reads = PARITY_ROUTES.filter(([method]) => method === 'GET');
  for (const token of ['jeton-ada', 'jeton-gerant', 'jeton-configure']) {
    for (const [, routePath] of reads) {
      const response = await call('GET', routePath, token);
      assert.equal(response.status, 200, `${routePath} (${token})`);
      assert.equal(response.cache, 'no-store');
    }
  }
});

test('aucune route de parité ne fuite un secret d’environnement ni un champ token', async () => {
  for (const [method, routePath] of PARITY_ROUTES) {
    const response = await asAdmin(method, routePath, method === 'GET' ? undefined : {});
    for (const secret of Object.values(SECRETS)) {
      assert.ok(!response.raw.includes(secret), `${method} ${routePath} expose un secret`);
    }
    assert.ok(!/token"\s*:\s*"/i.test(response.raw), `${method} ${routePath} expose un champ token`);
  }
});

test('Membres, économie, paie et rôles d’activité : lecture, mise à jour et simulation', async () => {
  const users = await asAdmin('GET', '/api/activity/admin/users?sort=money&limit=10');
  assert.equal(users.status, 200);
  assert.equal(users.body.users[0].name, 'Ada');

  const eco = await asAdmin('GET', '/api/activity/admin/economy?days=7');
  assert.equal(eco.status, 200);
  assert.equal(eco.body.days, 7);
  assert.equal(eco.body.supply, 4500);

  const savedPayroll = await asAdmin('POST', '/api/activity/admin/payroll', { enabled: false, budgetPerActive: 200 });
  assert.equal(savedPayroll.status, 200);
  const payroll = await asAdmin('GET', '/api/activity/admin/payroll');
  assert.equal(payroll.body.enabled, false);
  assert.equal(payroll.body.budgetPerActive, 200);

  const preview = await asAdmin('GET', '/api/activity/admin/payroll/preview?budgetPerActive=200&smicPercent=30&qualificationThreshold=1800');
  assert.equal(preview.status, 200);
  assert.equal(preview.body.qualified, 2);

  assert.equal((await asAdmin('POST', '/api/activity/admin/activity-roles', { activeThresholdPercent: 15 })).status, 200);
  assert.equal((await asAdmin('GET', '/api/activity/admin/activity-roles')).body.activeThresholdPercent, 15);
  assert.equal((await asAdmin('POST', '/api/activity/admin/activity-roles/run')).status, 200);
});

test('Jeux, Quiz, Peak Hunters, Communauté et Paramètres : validations et mutations', async () => {
  assert.equal((await asAdmin('POST', '/api/activity/admin/arcade/toggle', { game: 'inconnu' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/arcade/toggle', { game: 'shifumi' })).status, 200);
  assert.equal((await asAdmin('POST', '/api/activity/admin/arcade/toggle-all', { enabled: true })).body.enabled, true);

  assert.equal((await asAdmin('POST', '/api/activity/admin/peak-hunters/give-expeditions', { tier: 'invalide', amount: 1 })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/peak-hunters/give-expeditions', { tier: 'sentier', amount: 0 })).status, 400);
  const given = await asAdmin('POST', '/api/activity/admin/peak-hunters/give-expeditions', { tier: 'falaise', amount: 2 });
  assert.equal(given.status, 200);
  assert.equal(given.body.count, 8);

  assert.equal((await asAdmin('POST', '/api/activity/admin/party/events', { name: '' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/party/events/party-1/end', { attendedIds: [], money: 150 })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/party/events/party-1/image', { image: 'not-a-url' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/chat-gaming/games', { name: 'a' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/personality-test/launch', { subject: '' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/personality-test/close', { testId: '' })).status, 400);

  assert.equal((await asAdmin('POST', '/api/activity/admin/config/inconnue', {})).status, 404);
  assert.equal((await asAdmin('POST', '/api/activity/admin/config/general', { prefix: '?' })).status, 200);
  assert.equal((await asAdmin('GET', '/api/activity/admin/config')).body.general.prefix, '?');

  assert.equal((await asAdmin('POST', '/api/activity/admin/voice/join-channels', { channelId: 'invalide' })).status, 400);
  assert.equal((await asAdmin('POST', '/api/activity/admin/voice/join-channels', { channelId: FAKE_VOICE })).status, 200);
});

test('Signalements du quiz : correction et désactivation depuis un quiz récent, même sans signalement', async () => {
  const base = '/api/activity/admin/quiz-reports';
  const question = encodeURIComponent('bank:capitale-australie');
  const view = await asAdmin('GET', base);
  assert.equal(view.status, 200);
  assert.equal(view.body.openCount, 0);
  assert.equal(view.body.sessions[0].questions[0].questionId, 'bank:capitale-australie');

  assert.equal((await asAdmin('POST', `${base}/${question}/correct`, { choice: 'Canberra' })).status, 404);
  assert.equal((await asAdmin('POST', `${base}/${question}/ignore`, {})).status, 404);
  const sessionId = '2026-12-21-abc123';
  assert.equal((await asAdmin('POST', `${base}/${question}/correct`, { choice: 'Brisbane', sessionId })).status, 400);
  const corrected = await asAdmin('POST', `${base}/${question}/correct`, { choice: 'Canberra', catchUp: true, sessionId });
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.action, 'corrected');
  assert.deepEqual(corrected.body.catchUp, { participants: 0, credited: 0, streaksRestored: 0, alreadyCredited: 0, failed: 0 });
  assert.equal(corrected.body.view.sessions[0].questions[0].answer, 1);

  const disabled = await asAdmin('POST', `${base}/${question}/disable`, { sessionId });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.body.view.sessions[0].questions[0].disabled, true);
});

test('/admin web affiche le bandeau de transition vers l’Activity tout en restant intact', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/admin.html'), 'utf8');
  assert.match(html, /activity-banner/);
  assert.match(html, /⚙️ Admin/);
  assert.match(html, /id="tab-overview"/);
  assert.match(html, /id="tab-general"/);
  assert.match(html, /id="tab-logs"/);
});
