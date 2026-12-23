import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GamesHubSettings, HubActivity } from '../games-hub.types';
import { HUB_CHANNEL, MemoryGamesHubStore, OTHER_CHANNEL } from '../testing/games-hub-fakes';
import { GamesHubChannelNameService } from './games-hub-channel-name.service';
import { GamesHubConfigService } from './games-hub-config.service';

const GUILD = 'guild1';
const ORIGINAL = '🎲・salle-des-jeux';

interface Request {
  channelId: string;
  name: string;
  urgent: boolean;
}

async function harness(activity: HubActivity = { live: [], upcoming: [] }) {
  const config = new GamesHubConfigService(new MemoryGamesHubStore());
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  const requests: Request[] = [];
  const retried: string[] = [];
  const state = { activity, names: new Map<string, string | null>([[HUB_CHANNEL, ORIGINAL], [OTHER_CHANNEL, 'général']]) };
  const service = new GamesHubChannelNameService({
    config,
    activity: async () => state.activity,
    currentName: channelId => state.names.get(channelId) ?? null,
    queue: {
      request: (channelId, name, options = {}) => {
        requests.push({ channelId, name, urgent: options.urgent ?? false });
        state.names.set(channelId, name);
      },
      retryFailed: channelId => retried.push(channelId),
      upcomingName: () => null,
    },
    now: () => new Date('2026-12-23T11:00:00Z'),
  });
  const change = async (patch: Partial<GamesHubSettings>) => {
    const before = (await config.load(GUILD)).settings;
    const after = (await config.update(GUILD, patch)).settings;
    await service.settingsChanged(GUILD, before, after);
  };
  return { config, service, requests, retried, state, change };
}

const bingo = (played: number): HubActivity => ({ live: [{ game: 'bingo', played, total: 100 }], upcoming: [] });
const summary = (requests: Request[]) => requests.map(r => [r.channelId === HUB_CHANNEL ? 'hub' : 'autre', r.name, r.urgent]);

test('le nom d’origine est mémorisé avant le premier renommage, puis repris sans jeu', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  assert.deepEqual((await h.config.load(GUILD)).names, { channelId: HUB_CHANNEL, originalName: ORIGINAL });
  h.state.activity = bingo(2);
  await h.service.refresh();
  h.state.activity = { live: [], upcoming: [] };
  await h.service.refresh();
  assert.deepEqual(summary(h.requests), [
    ['hub', '🕹️・bingo-1-sur-100', true],
    ['hub', '🕹️・bingo-2-sur-100', false],
    ['hub', ORIGINAL, true],
  ]);
  assert.equal((await h.config.load(GUILD)).names.originalName, ORIGINAL, 'jamais écrasé par un nom de jeu');
});

test('salon absent du cache : rien n’est renommé tant que son nom d’origine est inconnu', async () => {
  const h = await harness(bingo(1));
  h.state.names.delete(HUB_CHANNEL);
  await h.service.refresh();
  assert.equal(h.requests.length, 0);
  assert.equal((await h.config.load(GUILD)).names.originalName, null);
});

test('désactivé : le nom d’origine est rendu une fois, puis plus aucune demande', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  await h.change({ dynamicNameEnabled: false, idleName: 'autre-nom' });
  await h.service.refresh();
  assert.deepEqual(summary(h.requests), [
    ['hub', '🕹️・bingo-1-sur-100', true],
    ['hub', ORIGINAL, true],
  ]);
  assert.equal((await h.config.load(GUILD)).names.originalName, null);
});

test('réactivé : le nom d’origine est relu sur le salon, pas sur un ancien nom de jeu', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  await h.change({ dynamicNameEnabled: false });
  h.state.names.set(HUB_CHANNEL, '🕹️・jeux-renommé-à-la-main');
  await h.change({ dynamicNameEnabled: true });
  assert.equal((await h.config.load(GUILD)).names.originalName, '🕹️・jeux-renommé-à-la-main');
});

test('changement de salon, quel que soit l’appelant : l’ancien reprend son nom d’origine, le nouveau est renommé tout de suite', async () => {
  const h = await harness(bingo(1));
  h.config.onSettingsChanged((guildId, before, after) => h.service.settingsChanged(guildId, before, after));
  await h.service.refresh();
  await h.config.update(GUILD, { channelId: OTHER_CHANNEL });
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(summary(h.requests), [
    ['hub', '🕹️・bingo-1-sur-100', true],
    ['hub', ORIGINAL, true],
    ['autre', '🕹️・bingo-1-sur-100', true],
  ]);
  assert.deepEqual((await h.config.load(GUILD)).names, { channelId: OTHER_CHANNEL, originalName: 'général' });
});

test('nouveau format : appliqué sans attendre, et les essais suspendus après une erreur reprennent', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  await h.change({ nameTemplate: '🎲・{jeu}-{progression}' });
  assert.deepEqual(h.requests.at(-1), { channelId: HUB_CHANNEL, name: '🎲・bingo-1-sur-100', urgent: true });
  assert.deepEqual(h.retried, [HUB_CHANNEL]);
});

test('appels rapprochés fusionnés : une seule relecture supplémentaire', async () => {
  const h = await harness(bingo(1));
  let reads = 0;
  const service = new GamesHubChannelNameService({
    config: h.config,
    activity: async () => {
      reads++;
      return bingo(reads);
    },
    currentName: () => ORIGINAL,
    queue: { request: () => {}, retryFailed: () => {}, upcomingName: () => null },
  });
  await Promise.all([service.refresh(), service.refresh(), service.refresh(), service.refresh()]);
  assert.equal(reads, 2);
});

test('sans salon configuré : rien à renommer', async () => {
  const h = await harness(bingo(1));
  await h.config.update(GUILD, { channelId: null });
  await h.service.refresh();
  assert.equal(h.requests.length, 0);
});
