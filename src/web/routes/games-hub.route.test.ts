import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import gamesHubRoute, { type GamesHubChannelOption, type GamesHubRouteDeps } from './games-hub.route';
import { DEFAULT_GAMES_HUB_SETTINGS, type GamesHubSettings } from '../../features/games-hub/games-hub.types';
import { GamesHubConfigService } from '../../features/games-hub/services/games-hub-config.service';
import { GamesHubCleanupService } from '../../features/games-hub/services/games-hub-cleanup.service';
import { GamesHubPanelService } from '../../features/games-hub/services/games-hub-panel.service';
import {
  FakeHubChannel,
  FakePanelMessages,
  HUB_CHANNEL,
  MemoryGamesHubStore,
  missingPermissions,
  OTHER_CHANNEL,
  samplePanelData,
} from '../../features/games-hub/testing/games-hub-fakes';
import type { BotClient } from '../../bot/client';

process.env.WEB_JWT_SECRET = 'secret-de-test';

const CHANNELS: GamesHubChannelOption[] = [
  { id: HUB_CHANNEL, name: 'jeux' },
  { id: OTHER_CHANNEL, name: 'general' },
];

let store: MemoryGamesHubStore;
let messages: FakePanelMessages;
let hub: FakeHubChannel;
let guildId: string | null;
let panelService: GamesHubPanelService;
const config = () => new GamesHubConfigService(store);
const deps: GamesHubRouteDeps = {
  guildId: () => guildId,
  config: { load: id => config().load(id), update: (id, patch) => config().update(id, patch) },
  panels: {
    publishOrUpdatePanel: id => panelService.publishOrUpdatePanel(id),
    removePanel: id => panelService.removePanel(id),
    cleanNow: id => panelService.cleanNow(id),
    status: (id, current) => panelService.status(id, current),
  },
  channels: async () => CHANNELS,
  channelNames: { settingsChanged: async (before, after) => void settingsChanges.push([before, after]) },
};
let settingsChanges: [GamesHubSettings, GamesHubSettings][] = [];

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
  app.use(gamesHubRoute({} as BotClient, deps));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  store = new MemoryGamesHubStore();
  messages = new FakePanelMessages();
  hub = new FakeHubChannel();
  guildId = 'guild1';
  panelService = new GamesHubPanelService({
    config: config(),
    messages,
    cleanup: new GamesHubCleanupService(hub),
    data: async () => samplePanelData(),
  });
});

after(() => { server.close(); });

const ROUTES: [string, string][] = [
  ['GET', '/api/games-hub/config'],
  ['PUT', '/api/games-hub/config'],
  ['POST', '/api/games-hub/panel/publish'],
  ['POST', '/api/games-hub/clean'],
];

test('toutes les routes /api/games-hub exigent le jeton admin', async () => {
  for (const [method, path] of ROUTES) {
    assert.equal((await call(method, path, method === 'GET' ? undefined : {}, null)).status, 401, `${method} ${path}`);
    assert.equal((await call(method, path, method === 'GET' ? undefined : {}, 'jeton-invalide')).status, 401, `${method} ${path}`);
  }
});

test('sans GUILD_ID : 503', async () => {
  guildId = null;
  assert.equal((await call('GET', '/api/games-hub/config')).status, 503);
});

test('GET renvoie la config par défaut, l’état du panneau et les salons textuels', async () => {
  const { status, body } = await call('GET', '/api/games-hub/config');
  assert.equal(status, 200);
  assert.deepEqual(body.config, DEFAULT_GAMES_HUB_SETTINGS);
  assert.equal(body.panel.published, false);
  assert.deepEqual(body.channels, CHANNELS);
});

test('PUT règle le salon et l’interrupteur de minuit', async () => {
  const { status, body } = await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  assert.equal(status, 200);
  assert.deepEqual(body.config, { ...DEFAULT_GAMES_HUB_SETTINGS, channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  assert.deepEqual(body.panelSync, { outcome: 'none' });
});

test('PUT du nom dynamique : enregistré et transmis au renommage avec l’état d’avant', async () => {
  settingsChanges = [];
  const { status, body } = await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL, dynamicNameEnabled: false, nameTemplate: '🎲・{jeu}' });
  assert.equal(status, 200);
  assert.equal(body.config.dynamicNameEnabled, false);
  assert.equal(settingsChanges.length, 1);
  const [before, after] = settingsChanges[0];
  assert.equal(before.dynamicNameEnabled, true);
  assert.deepEqual([after.dynamicNameEnabled, after.nameTemplate], [false, '🎲・{jeu}']);
});

test('PUT refuse un salon absent du serveur et un champ inconnu', async () => {
  const unknown = await call('PUT', '/api/games-hub/config', { channelId: '999999999999999999' });
  assert.equal(unknown.status, 400);
  assert.match(unknown.body.error, /introuvable/);
  const invalid = await call('PUT', '/api/games-hub/config', { panelMessageId: '1' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body.errors, ['Champ inconnu : panelMessageId']);
});

test('publier sans salon : 400 explicite ; avec salon : créé puis mis à jour en place', async () => {
  const missing = await call('POST', '/api/games-hub/panel/publish');
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /Aucun salon/);

  await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL });
  const created = await call('POST', '/api/games-hub/panel/publish');
  assert.equal(created.body.outcome, 'created');
  assert.equal(created.body.panel.published, true);
  assert.equal((await call('POST', '/api/games-hub/panel/publish')).body.outcome, 'updated');
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 1);
});

test('changer de salon déplace le panneau publié', async () => {
  await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL });
  await call('POST', '/api/games-hub/panel/publish');
  const { body } = await call('PUT', '/api/games-hub/config', { channelId: OTHER_CHANNEL });
  assert.deepEqual(body.panelSync, { outcome: 'moved' });
  assert.equal(messages.inChannel(OTHER_CHANNEL).length, 1);
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 0);
});

test('nettoyer maintenant préserve toujours le panneau', async () => {
  await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL });
  await call('POST', '/api/games-hub/panel/publish');
  const panelId = (await config().load('guild1')).panel.messageId!;
  const now = Date.now();
  hub.add(60_000, now, { id: panelId });
  hub.add(1000, now);
  hub.add(2000, now);
  hub.add(3000, now);

  const { status, body } = await call('POST', '/api/games-hub/clean');
  assert.equal(status, 200);
  assert.equal(body.cleanup.deleted, 3);
  assert.equal(body.panelOutcome, 'updated');
  assert.match(body.summary, /3 message\(s\) supprimé\(s\)/);
  assert.deepEqual(hub.ids(), [panelId]);
});

test('nettoyer sans permission : rapport d’arrêt, pas d’erreur serveur', async () => {
  await call('PUT', '/api/games-hub/config', { channelId: HUB_CHANNEL });
  hub.add(1000, Date.now());
  hub.add(2000, Date.now());
  hub.failBulk = missingPermissions();
  const { status, body } = await call('POST', '/api/games-hub/clean');
  assert.equal(status, 200);
  assert.equal(body.cleanup.stoppedBy, 'missing-permission');
  assert.match(body.summary, /Gérer les messages/);
});

test('nettoyer sans salon : 400', async () => {
  const { status, body } = await call('POST', '/api/games-hub/clean');
  assert.equal(status, 400);
  assert.match(body.error, /Aucun salon/);
});
