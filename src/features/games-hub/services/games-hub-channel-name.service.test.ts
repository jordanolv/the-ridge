import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HubActivity } from '../games-hub.types';
import { HUB_CHANNEL, MemoryGamesHubStore } from '../testing/games-hub-fakes';
import { GamesHubChannelNameService } from './games-hub-channel-name.service';
import { GamesHubConfigService } from './games-hub-config.service';

const GUILD = 'guild1';
const OTHER_CHANNEL = '222222222222222222';

async function harness(activity: HubActivity = { live: [], upcoming: [] }) {
  const config = new GamesHubConfigService(new MemoryGamesHubStore());
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  const requests: { channelId: string; name: string; urgent: boolean; current: string | null | undefined }[] = [];
  const state = { activity };
  const service = new GamesHubChannelNameService({
    config,
    activity: async () => state.activity,
    currentName: () => '🕹️・jeux',
    queue: { request: (channelId, name, options = {}) => requests.push({ channelId, name, urgent: options.urgent ?? false, current: options.current }) },
    now: () => new Date('2026-12-23T11:00:00Z'),
  });
  return { config, service, requests, state };
}

const bingo = (played: number): HubActivity => ({ live: [{ game: 'bingo', played, total: 100 }], upcoming: [] });

test('urgent au premier passage et à chaque changement de jeu, pas pour la progression', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  h.state.activity = bingo(2);
  await h.service.refresh();
  h.state.activity = { live: [], upcoming: [] };
  await h.service.refresh();
  assert.deepEqual(
    h.requests.map(r => [r.name, r.urgent]),
    [
      ['🕹️・bingo-1-sur-100', true],
      ['🕹️・bingo-2-sur-100', false],
      ['🕹️・jeux', true],
    ],
  );
  assert.equal(h.requests[0].current, '🕹️・jeux');
});

test('désactivé : plus aucune demande, et le nom au repos est rétabli une fois', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  const before = (await h.config.load(GUILD)).settings;
  const after = (await h.config.update(GUILD, { dynamicNameEnabled: false })).settings;
  await h.service.settingsChanged(before, after);
  await h.service.refresh();
  assert.deepEqual(
    h.requests.map(r => [r.name, r.urgent]),
    [
      ['🕹️・bingo-1-sur-100', true],
      ['🕹️・jeux', true],
    ],
  );
});

test('changement de salon : l’ancien reprend son nom au repos, le nouveau est renommé tout de suite', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  const before = (await h.config.load(GUILD)).settings;
  const after = (await h.config.update(GUILD, { channelId: OTHER_CHANNEL })).settings;
  await h.service.settingsChanged(before, after);
  assert.deepEqual(
    h.requests.slice(1).map(r => [r.channelId, r.name, r.urgent]),
    [
      [HUB_CHANNEL, '🕹️・jeux', true],
      [OTHER_CHANNEL, '🕹️・bingo-1-sur-100', true],
    ],
  );
});

test('nouveau format : appliqué sans attendre la fenêtre de 5 min', async () => {
  const h = await harness(bingo(1));
  await h.service.refresh();
  const before = (await h.config.load(GUILD)).settings;
  const after = (await h.config.update(GUILD, { nameTemplate: '🎲・{jeu}-{progression}' })).settings;
  await h.service.settingsChanged(before, after);
  assert.deepEqual(h.requests.at(-1), { channelId: HUB_CHANNEL, name: '🎲・bingo-1-sur-100', urgent: true, current: '🕹️・jeux' });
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
    currentName: () => null,
    queue: { request: () => {} },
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
