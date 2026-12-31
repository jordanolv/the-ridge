import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { REFUGE_SECTION_IDS } from '../../features/refuge/refuge.types';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import refugeRoute, { type RefugeChannelOption, type RefugeRouteDeps } from './refuge.route';
import { RefugeConfigService } from '../../features/refuge/services/refuge-config.service';
import { RefugePanelService } from '../../features/refuge/services/refuge-panel.service';
import { refugePanel } from '../../features/refuge/services/refuge-panel.view';
import { CHANNEL_A, CHANNEL_B, CHANNEL_RL, FakePanelMessages, MemoryRefugeStore } from '../../features/refuge/testing/refuge-fakes';
import type { BotClient } from '../../bot/client';

process.env.WEB_JWT_SECRET = 'secret-de-test';

const CHANNELS: RefugeChannelOption[] = [
  { id: CHANNEL_A, name: 'le-refuge', kind: 'text', parentName: null },
  { id: CHANNEL_B, name: 'commandes', kind: 'text', parentName: null },
  { id: CHANNEL_RL, name: 'rocket-league', kind: 'thread', parentName: 'jeux' },
];

let store: MemoryRefugeStore;
let messages: FakePanelMessages;
let guildId: string | null;
const deps: RefugeRouteDeps = {
  guildId: () => guildId,
  config: {
    load: id => new RefugeConfigService(store).load(id),
    update: (id, patch) => new RefugeConfigService(store).update(id, patch),
    targetChannels: settings => new RefugeConfigService(store, { rocketLeagueChannelId: async () => CHANNEL_RL }).targetChannels(settings),
  },
  panels: {
    publishOrUpdatePanel: id => panels().publishOrUpdatePanel(id),
    removePanel: id => panels().removePanel(id),
    status: (id, config) => panels().status(id, config),
  },
  channels: async () => CHANNELS,
};
let panelService: RefugePanelService;
const panels = () => panelService;

let server: Server;
let base: string;
const token = jwt.sign({ admin: true }, 'secret-de-test');

async function call(method: string, path: string, body?: unknown, auth: string | null = token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

before(async () => {
  const app = express();
  app.use(express.json());
  app.use(refugeRoute({} as BotClient, deps));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  store = new MemoryRefugeStore();
  messages = new FakePanelMessages();
  guildId = 'guild1';
  panelService = new RefugePanelService({ config: new RefugeConfigService(store), messages, render: settings => refugePanel(settings) });
});

after(() => { server.close(); });

const ROUTES: [string, string][] = [
  ['GET', '/api/refuge/config'],
  ['PUT', '/api/refuge/config'],
  ['POST', '/api/refuge/panel/publish'],
  ['DELETE', '/api/refuge/panel'],
];

test('toutes les routes /api/refuge exigent le jeton admin', async () => {
  const notAdmin = jwt.sign({ admin: false }, 'secret-de-test');
  const forged = jwt.sign({ admin: true }, 'autre-secret');
  for (const [method, path] of ROUTES) {
    const body = method === 'PUT' ? { contextualButtonsEnabled: false } : undefined;
    assert.equal((await call(method, path, body, null)).status, 401, `${method} ${path} sans jeton`);
    assert.equal((await call(method, path, body, notAdmin)).status, 401, `${method} ${path} non admin`);
    assert.equal((await call(method, path, body, forged)).status, 401, `${method} ${path} jeton forgé`);
  }
  assert.equal(store.docs.size, 0);
  assert.equal(messages.messages.size, 0);
});

test('GET : config par défaut, statut du panneau, salons et catalogue', async () => {
  const res = await call('GET', '/api/refuge/config');
  assert.equal(res.status, 200);
  assert.equal(res.body.config.actions.daily.publicEcho, 'always');
  assert.equal(res.body.config.actions['rl-tournaments'].publicEcho, 'always');
  assert.deepEqual(res.body.panel, { configuredChannelId: null, published: false, channelId: null, messageId: null, upToDate: false });
  assert.deepEqual(res.body.targets.rocketLeagueChannelId, { channelId: CHANNEL_RL, source: 'fallback' });
  assert.deepEqual(res.body.channels, CHANNELS);
  assert.equal(res.body.catalog.sections.length, 7);
  assert.deepEqual(res.body.catalog.placements.map((placement: { id: string }) => placement.id), ['lead', 'row', 'universe']);
  assert.equal(res.body.catalog.limits.maxRows, 5);
});

test('PUT : enregistre un patch valide et le renvoie', async () => {
  const res = await call('PUT', '/api/refuge/config', {
    panelChannelId: CHANNEL_A,
    actions: { balance: { publicEcho: 'always', cooldownSeconds: 60 } },
    highlights: { dailyStreakMilestones: [30, 7] },
    contextualButtonsEnabled: false,
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.config.actions.balance.cooldownSeconds, 60);
  assert.deepEqual(res.body.config.highlights.dailyStreakMilestones, [7, 30]);
  assert.equal(res.body.panelSync.outcome, 'none');
  assert.equal((await call('GET', '/api/refuge/config')).body.config.contextualButtonsEnabled, false);
});

test('PUT : cas invalides refusés en 400 sans rien écrire', async () => {
  const cases: [unknown, RegExp][] = [
    [{ panelChannelId: 'general' }, /salon Discord invalide/],
    [{ activityChannelId: '999999999999999999' }, /Salon introuvable/],
    [{ actions: { profile: { publicEcho: 'loud' } } }, /publicEcho/],
    [{ actions: { profile: { cooldownSeconds: -3 } } }, /cooldownSeconds/],
    [{ highlights: { dailyStreakMilestones: [0] } }, /dailyStreakMilestones/],
    [{ sections: ['my-space', 'my-space'].map(id => ({ id, enabled: true })) }, /doit apparaître une fois/],
    [{ title: 'Camp' }, /title : champ inconnu/],
    [{ sections: REFUGE_SECTION_IDS.map(id => ({ id, enabled: false })) }, /au moins un bouton/],
    [{ unknownField: true }, /champ inconnu/],
    [[1, 2], /objet attendu/],
  ];
  for (const [body, error] of cases) {
    const res = await call('PUT', '/api/refuge/config', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(res.body.error, error, JSON.stringify(body));
  }
  assert.equal(store.docs.size, 0);
});

test('publish : 400 tant qu’aucun salon n’est choisi', async () => {
  const res = await call('POST', '/api/refuge/panel/publish');
  assert.equal(res.status, 400);
  assert.match(res.body.error, /Aucun salon/);
});

test('parcours dashboard : publier, modifier (mise à jour en place), déplacer, retirer', async () => {
  await call('PUT', '/api/refuge/config', { panelChannelId: CHANNEL_A });
  const published = await call('POST', '/api/refuge/panel/publish');
  assert.equal(published.status, 200);
  assert.equal(published.body.outcome, 'created');
  assert.equal(published.body.panel.published, true);
  assert.equal(published.body.panel.upToDate, true);

  const again = await call('POST', '/api/refuge/panel/publish');
  assert.equal(again.body.outcome, 'updated');
  assert.equal(messages.messages.size, 1);

  const withoutBalance = await call('PUT', '/api/refuge/config', { actions: { balance: { enabled: false } } });
  assert.equal(withoutBalance.body.panelSync.outcome, 'updated');
  assert.equal(withoutBalance.body.panel.upToDate, true);
  assert.doesNotMatch([...messages.messages.values()][0].body, /refuge:action:balance/);

  const cooldownOnly = await call('PUT', '/api/refuge/config', { actions: { daily: { cooldownSeconds: 30 } } });
  assert.equal(cooldownOnly.body.panelSync.outcome, 'none');

  const moved = await call('PUT', '/api/refuge/config', { panelChannelId: CHANNEL_B });
  assert.equal(moved.body.panelSync.outcome, 'moved');
  assert.equal(messages.inChannel(CHANNEL_A).length, 0);
  assert.equal(messages.inChannel(CHANNEL_B).length, 1);
  assert.equal(moved.body.panel.channelId, CHANNEL_B);

  const removed = await call('DELETE', '/api/refuge/panel');
  assert.equal(removed.status, 200);
  assert.equal(removed.body.removed, true);
  assert.equal(removed.body.panel.published, false);
  assert.equal(messages.messages.size, 0);

  const nothing = await call('DELETE', '/api/refuge/panel');
  assert.equal(nothing.body.removed, false);
});

test('PUT : vider le salon d’un panneau publié le retire', async () => {
  await call('PUT', '/api/refuge/config', { panelChannelId: CHANNEL_A });
  await call('POST', '/api/refuge/panel/publish');
  const res = await call('PUT', '/api/refuge/config', { panelChannelId: null });
  assert.equal(res.body.panelSync.outcome, 'removed');
  assert.equal(messages.messages.size, 0);
});

test('PUT : un échec Discord à la mise à jour garde la config et le signale', async () => {
  await call('PUT', '/api/refuge/config', { panelChannelId: CHANNEL_A });
  await call('POST', '/api/refuge/panel/publish');
  messages.lockedChannels.add(CHANNEL_A);
  const res = await call('PUT', '/api/refuge/config', { actions: { balance: { enabled: false } } });
  assert.equal(res.status, 200);
  assert.equal(res.body.config.actions.balance.enabled, false);
  assert.equal(res.body.panelSync.outcome, 'failed');
  assert.match(res.body.panelSync.error, /Missing Access/);
  assert.equal(res.body.panel.upToDate, false);
});

test('publish : erreur Discord inattendue renvoyée en 502', async () => {
  await call('PUT', '/api/refuge/config', { panelChannelId: CHANNEL_A });
  messages.lockedChannels.add(CHANNEL_A);
  const res = await call('POST', '/api/refuge/panel/publish');
  assert.equal(res.status, 502);
  assert.match(res.body.error, /Publication impossible/);
});

test('sans GUILD_ID : 503', async () => {
  guildId = null;
  for (const [method, path] of ROUTES) assert.equal((await call(method, path, method === 'PUT' ? {} : undefined)).status, 503, `${method} ${path}`);
});
