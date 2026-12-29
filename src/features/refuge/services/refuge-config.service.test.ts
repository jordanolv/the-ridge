import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFUGE_SECTION_IDS } from '../refuge.types';
import { CHANNEL_A, CHANNEL_B, CHANNEL_RL, MemoryRefugeStore } from '../testing/refuge-fakes';
import { RefugeConfigService, RefugeConfigValidationError } from './refuge-config.service';
import { defaultRefugeSettings } from './refuge-config.rules';

test('sans document : réglages par défaut et aucun panneau', async () => {
  const config = await new RefugeConfigService(new MemoryRefugeStore()).load('g1');
  assert.deepEqual(config.settings, defaultRefugeSettings());
  assert.deepEqual(config.panel, { channelId: null, messageId: null, signature: null });
});

test('update persiste un patch valide, par serveur', async () => {
  const store = new MemoryRefugeStore();
  const service = new RefugeConfigService(store);
  await service.update('g1', { panelChannelId: CHANNEL_A, contextualButtonsEnabled: false });
  assert.equal((await service.load('g1')).settings.contextualButtonsEnabled, false);
  assert.equal((await service.load('g2')).settings.contextualButtonsEnabled, true);
});

test('update refuse un patch invalide sans rien écrire', async () => {
  const store = new MemoryRefugeStore();
  const service = new RefugeConfigService(store);
  await assert.rejects(service.update('g1', { panelChannelId: 'oops' }), RefugeConfigValidationError);
  assert.equal(store.docs.size, 0);
});

test('update refuse un panneau sans aucun bouton', async () => {
  const service = new RefugeConfigService(new MemoryRefugeStore());
  const sections = REFUGE_SECTION_IDS.map(id => ({ id, enabled: false }));
  await assert.rejects(service.update('g1', { sections }), (error: RefugeConfigValidationError) => /au moins un bouton/.test(error.message));
});

test('update ne touche pas à l’état du panneau publié', async () => {
  const store = new MemoryRefugeStore();
  const service = new RefugeConfigService(store);
  await service.savePanel('g1', { channelId: CHANNEL_A, messageId: 'm1', signature: 's' });
  await service.update('g1', { contextualButtonsEnabled: false });
  assert.deepEqual((await service.load('g1')).panel, { channelId: CHANNEL_A, messageId: 'm1', signature: 's' });
});

test('salons cibles : surcharge du Refuge, sinon repli sur la config existante', async () => {
  const service = new RefugeConfigService(new MemoryRefugeStore(), {
    rocketLeagueChannelId: async () => CHANNEL_RL,
    collectionChannelId: async () => { throw new Error('base indisponible'); },
    challengesChannelId: async () => null,
  });
  const { settings } = await service.update('g1', { activityChannelId: CHANNEL_A });
  assert.deepEqual(await service.targetChannels(settings), {
    activityChannelId: { channelId: CHANNEL_A, source: 'refuge' },
    rocketLeagueChannelId: { channelId: CHANNEL_RL, source: 'fallback' },
    collectionChannelId: { channelId: null, source: 'none' },
    challengesChannelId: { channelId: null, source: 'none' },
  });
  const overridden = await service.update('g1', { rocketLeagueChannelId: CHANNEL_B });
  assert.deepEqual((await service.targetChannels(overridden.settings)).rocketLeagueChannelId, { channelId: CHANNEL_B, source: 'refuge' });
});

test('deux enregistrements simultanés sur des champs différents sont tous les deux conservés', async () => {
  const service = new RefugeConfigService(new MemoryRefugeStore());
  await Promise.all([service.update('g1', { panelChannelId: CHANNEL_A }), service.update('g1', { contextualButtonsEnabled: false })]);
  const { settings } = await service.load('g1');
  assert.equal(settings.panelChannelId, CHANNEL_A);
  assert.equal(settings.contextualButtonsEnabled, false);
});
