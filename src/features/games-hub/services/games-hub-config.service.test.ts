import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_CHANNEL, MemoryGamesHubStore } from '../testing/games-hub-fakes';
import { GamesHubConfigService, GamesHubConfigValidationError } from './games-hub-config.service';

test('par défaut : aucun salon, nettoyage de minuit activé', async () => {
  const config = await new GamesHubConfigService(new MemoryGamesHubStore()).load('guild1');
  assert.deepEqual(config.settings, { channelId: null, midnightCleanupEnabled: true });
  assert.equal(config.panel.messageId, null);
});

test('le salon et l’interrupteur se règlent, le panneau publié n’est pas touché', async () => {
  const store = new MemoryGamesHubStore();
  const service = new GamesHubConfigService(store);
  await service.savePanel('guild1', { channelId: HUB_CHANNEL, messageId: 'm1', signature: 's' });
  await service.update('guild1', { channelId: HUB_CHANNEL });
  const after = await service.update('guild1', { midnightCleanupEnabled: false });
  assert.deepEqual(after.settings, { channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  assert.equal((await service.load('guild1')).panel.messageId, 'm1');
  assert.equal((await service.update('guild1', { channelId: '' })).settings.channelId, null);
});

test('patch strict : champ inconnu, salon invalide ou type faux refusés', async () => {
  const service = new GamesHubConfigService(new MemoryGamesHubStore());
  for (const patch of [{ panelMessageId: '1' }, { channelId: 'abc' }, { midnightCleanupEnabled: 'oui' }, null, []]) {
    await assert.rejects(service.update('guild1', patch), GamesHubConfigValidationError);
  }
  assert.deepEqual((await service.load('guild1')).settings, { channelId: null, midnightCleanupEnabled: true });
});
