import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAMES_HUB_SETTINGS } from '../games-hub.types';
import { HUB_CHANNEL, MemoryGamesHubStore } from '../testing/games-hub-fakes';
import { GamesHubConfigService, GamesHubConfigValidationError } from './games-hub-config.service';

test('par défaut : aucun salon, nettoyage de minuit et nom dynamique activés', async () => {
  const config = await new GamesHubConfigService(new MemoryGamesHubStore()).load('guild1');
  assert.deepEqual(config.settings, {
    channelId: null,
    midnightCleanupEnabled: true,
    dynamicNameEnabled: true,
    idleName: '',
    nameTemplate: '🕹️・{jeu}-{progression}',
  });
  assert.equal(config.panel.messageId, null);
});

test('le salon et l’interrupteur se règlent, le panneau publié n’est pas touché', async () => {
  const store = new MemoryGamesHubStore();
  const service = new GamesHubConfigService(store);
  await service.savePanel('guild1', { channelId: HUB_CHANNEL, messageId: 'm1', signature: 's' });
  await service.update('guild1', { channelId: HUB_CHANNEL });
  const after = await service.update('guild1', { midnightCleanupEnabled: false });
  assert.deepEqual(after.settings, { ...DEFAULT_GAMES_HUB_SETTINGS, channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  assert.equal((await service.load('guild1')).panel.messageId, 'm1');
  assert.equal((await service.update('guild1', { channelId: '' })).settings.channelId, null);
});

test('patch strict : champ inconnu, salon invalide ou type faux refusés', async () => {
  const service = new GamesHubConfigService(new MemoryGamesHubStore());
  const invalid = [
    { panelMessageId: '1' },
    { channelId: 'abc' },
    { midnightCleanupEnabled: 'oui' },
    { dynamicNameEnabled: 1 },
    { idleName: ' / ' },
    { idleName: 'jeux\u202E' },
    { nameTemplate: '🕹️・{jeu}\u0000' },
    { nameTemplate: '\u2066{jeu}' },
    { idleName: 'x'.repeat(101) },
    { nameTemplate: '🕹️・{progression}' },
    { nameTemplate: 42 },
    null,
    [],
  ];
  for (const patch of invalid) {
    await assert.rejects(service.update('guild1', patch), GamesHubConfigValidationError);
  }
  assert.deepEqual((await service.load('guild1')).settings, DEFAULT_GAMES_HUB_SETTINGS);
});

test('nom dynamique : interrupteur, nom au repos et format réglables', async () => {
  const service = new GamesHubConfigService(new MemoryGamesHubStore());
  const after = await service.update('guild1', { dynamicNameEnabled: false, idleName: '  🎮・salle-de-jeux ', nameTemplate: '🎮・{jeu}・{progression}' });
  assert.equal(after.settings.dynamicNameEnabled, false);
  assert.equal(after.settings.idleName, '🎮・salle-de-jeux');
  assert.equal(after.settings.nameTemplate, '🎮・{jeu}・{progression}');
  assert.equal((await service.update('guild1', { idleName: '   ' })).settings.idleName, '');
});

test('chaque changement de réglages est signalé avec l’état d’avant, quel que soit l’appelant', async () => {
  const service = new GamesHubConfigService(new MemoryGamesHubStore());
  const seen: [string, string | null, string | null][] = [];
  service.onSettingsChanged((guildId, before, after) => seen.push([guildId, before.channelId, after.channelId]));
  await service.update('guild1', { channelId: HUB_CHANNEL });
  await service.update('guild1', { channelId: null });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, [
    ['guild1', null, HUB_CHANNEL],
    ['guild1', HUB_CHANNEL, null],
  ]);
});

test('nom d’origine du salon mémorisé à part des réglages', async () => {
  const service = new GamesHubConfigService(new MemoryGamesHubStore());
  assert.deepEqual((await service.load('guild1')).names, { channelId: null, originalName: null });
  await service.saveNames('guild1', { channelId: HUB_CHANNEL, originalName: '🕹️・jeux' });
  await service.update('guild1', { idleName: 'x' });
  assert.deepEqual((await service.load('guild1')).names, { channelId: HUB_CHANNEL, originalName: '🕹️・jeux' });
});
