import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder } from 'discord.js';
import { CHANNEL_A, CHANNEL_B, FakePanelMessages, MemoryRefugeStore } from '../testing/refuge-fakes';
import type { RefugeProgramItem } from '../refuge-scene.types';
import { RefugeConfigService } from './refuge-config.service';
import { RefugePanelNotConfiguredError, RefugePanelService } from './refuge-panel.service';
import { refugePanelRenderer } from './refuge-panel.render';
import { refugePanel } from './refuge-panel.view';

async function harness(panelChannelId: string | null = CHANNEL_A) {
  const store = new MemoryRefugeStore();
  const config = new RefugeConfigService(store);
  const messages = new FakePanelMessages();
  const service = new RefugePanelService({ config, messages, render: settings => refugePanel(settings) });
  if (panelChannelId) await config.update('g1', { panelChannelId });
  return { store, config, messages, service };
}

test('publier sans salon réglé échoue proprement', async () => {
  const h = await harness(null);
  await assert.rejects(h.service.publishOrUpdatePanel('g1'), RefugePanelNotConfiguredError);
  assert.equal(h.messages.messages.size, 0);
});

const HIDE_BALANCE = { actions: { balance: { enabled: false } } };

test('republier édite le message en place au lieu d’en poster un second', async () => {
  const h = await harness();
  assert.equal(await h.service.publishOrUpdatePanel('g1'), 'created');
  await h.config.update('g1', HIDE_BALANCE);
  assert.equal(await h.service.publishOrUpdatePanel('g1'), 'updated');
  assert.deepEqual(h.messages.log, ['post:' + CHANNEL_A, 'edit:' + CHANNEL_A]);
  assert.equal(h.messages.messages.size, 1);
  assert.doesNotMatch([...h.messages.messages.values()][0].body, /refuge:action:balance/);
});

test('publications simultanées : un seul message', async () => {
  const h = await harness();
  const outcomes = await Promise.all([1, 2, 3].map(() => h.service.publishOrUpdatePanel('g1')));
  assert.deepEqual(outcomes, ['created', 'updated', 'updated']);
  assert.equal(h.messages.messages.size, 1);
});

test('publication et retrait simultanés restent ordonnés', async () => {
  const h = await harness();
  const [published, removed] = await Promise.all([h.service.publishOrUpdatePanel('g1'), h.service.removePanel('g1')]);
  assert.equal(published, 'created');
  assert.equal(removed, true);
  assert.equal(h.messages.messages.size, 0);
  assert.equal((await h.config.load('g1')).panel.messageId, null);
});

test('message supprimé à la main : la publication suivante en reposte un propre', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  h.messages.messages.clear();
  assert.equal(await h.service.publishOrUpdatePanel('g1'), 'created');
  assert.equal(h.messages.messages.size, 1);
  const { panel } = await h.config.load('g1');
  assert.ok(h.messages.messages.has(panel.messageId!));
});

test('changement de salon : l’ancien panneau est retiré avant de poster dans le nouveau', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  await h.config.update('g1', { panelChannelId: CHANNEL_B });
  assert.equal(await h.service.publishOrUpdatePanel('g1'), 'moved');
  assert.equal(h.messages.inChannel(CHANNEL_A).length, 0);
  assert.equal(h.messages.inChannel(CHANNEL_B).length, 1);
  assert.equal((await h.config.load('g1')).panel.channelId, CHANNEL_B);
});

test('ancien salon inaccessible : rien n’est reposté, le panneau reste connu', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  await h.config.update('g1', { panelChannelId: CHANNEL_B });
  h.messages.lockedChannels.add(CHANNEL_A);
  await assert.rejects(h.service.publishOrUpdatePanel('g1'), /Missing Access/);
  assert.equal(h.messages.inChannel(CHANNEL_B).length, 0);
  assert.equal((await h.config.load('g1')).panel.channelId, CHANNEL_A);
});

test('retirer supprime le message et oublie son id', async () => {
  const h = await harness();
  assert.equal(await h.service.removePanel('g1'), false);
  await h.service.publishOrUpdatePanel('g1');
  assert.equal(await h.service.removePanel('g1'), true);
  assert.equal(h.messages.messages.size, 0);
  assert.equal((await h.config.load('g1')).panel.messageId, null);
});

test('statut : publié, salon et fraîcheur du rendu', async () => {
  const h = await harness();
  assert.deepEqual(await h.service.status('g1'), { configuredChannelId: CHANNEL_A, published: false, channelId: null, messageId: null, upToDate: false });
  await h.service.publishOrUpdatePanel('g1');
  const published = await h.service.status('g1');
  assert.equal(published.published, true);
  assert.equal(published.upToDate, true);
  await h.config.update('g1', HIDE_BALANCE);
  assert.equal((await h.service.status('g1')).upToDate, false);
  await h.config.update('g1', { actions: { profile: { cooldownSeconds: 10 } } });
  await h.service.publishOrUpdatePanel('g1');
  await h.config.update('g1', { actions: { profile: { cooldownSeconds: 20 } } });
  assert.equal((await h.service.status('g1')).upToDate, true, 'un cooldown ne change pas le rendu');
});

test('démarrage : synchronise en place si le rendu a changé, sans doublon', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  assert.deepEqual(await h.service.syncPublishedPanels(), []);
  assert.deepEqual(h.messages.log, ['post:' + CHANNEL_A], 'rendu identique : aucun appel Discord');

  await h.config.update('g1', HIDE_BALANCE);
  const restarted = new RefugePanelService({ config: h.config, messages: h.messages, render: settings => refugePanel(settings) });
  assert.deepEqual(await restarted.syncPublishedPanels(), []);
  assert.deepEqual(h.messages.log, ['post:' + CHANNEL_A, 'edit:' + CHANNEL_A]);
  assert.equal(h.messages.messages.size, 1);
  assert.doesNotMatch([...h.messages.messages.values()][0].body, /refuge:action:balance/);
});

test('démarrage : un panneau supprimé à la main est oublié, pas reposté', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  h.messages.messages.clear();
  await h.config.update('g1', HIDE_BALANCE);
  assert.deepEqual(await h.service.syncPublishedPanels(), []);
  assert.equal(h.messages.messages.size, 0);
  assert.equal((await h.config.load('g1')).panel.messageId, null);
});

test('démarrage : un salon inaccessible est remonté sans bloquer', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  await h.config.update('g1', HIDE_BALANCE);
  h.messages.lockedChannels.add(CHANNEL_A);
  const failures = await h.service.syncPublishedPanels();
  assert.equal(failures.length, 1);
  assert.equal(failures[0].guildId, 'g1');
  assert.ok((await h.config.load('g1')).panel.messageId);
});

test('records : un nouveau podium édite le message en place, sans en reposter', async () => {
  const h = await harness();
  let podium = 'Alex';
  const render = (settings: Parameters<typeof refugePanel>[0]) => [refugePanel(settings), new ContainerBuilder().addTextDisplayComponents(text => text.setContent(`👑 ${podium}`))];
  const service = new RefugePanelService({ config: h.config, messages: h.messages, render });
  await service.publishOrUpdatePanel('g1');

  assert.deepEqual(await service.syncPublishedPanels(), []);
  podium = 'Bob';
  assert.deepEqual(await service.syncPublishedPanels(), []);
  assert.deepEqual(h.messages.log, ['post:' + CHANNEL_A, 'edit:' + CHANNEL_A], 'podium identique : aucun appel, podium changé : une édition');
  assert.equal(h.messages.messages.size, 1);
  assert.match([...h.messages.messages.values()][0].body, /👑 Bob/);
  assert.equal((await service.status('g1')).upToDate, true);
});

test('le panneau publié ne mentionne personne', async () => {
  const h = await harness();
  await h.service.publishOrUpdatePanel('g1');
  assert.deepEqual(h.messages.postOptions, [{ allowedMentions: { parse: [] } }]);
});

test('Topo : un programme qui change réédite le même message avec sa bannière, un rendu identique ne fait aucun appel', async () => {
  const h = await harness();
  let program: RefugeProgramItem[] = [];
  const guilds: string[] = [];
  const render = refugePanelRenderer({
    records: async () => [],
    program: async guildId => (guilds.push(guildId), program),
    banner: async () => ({ name: 'refuge-abc.jpg', data: Buffer.from('png') }),
    canAttachFiles: () => true,
    onError: assert.fail,
    now: () => new Date('2026-12-28T09:00:00Z'),
  });
  const service = new RefugePanelService({ config: h.config, messages: h.messages, render });
  await service.publishOrUpdatePanel('g1');
  assert.deepEqual(await service.syncPublishedPanels(), []);
  program = [{ emoji: '🎯', title: 'Bingo', detail: null, startsAt: new Date('2026-12-28T11:00:00Z'), live: false }];
  assert.deepEqual(await service.syncPublishedPanels(), []);

  assert.deepEqual(h.messages.log, ['post:' + CHANNEL_A, 'edit:' + CHANNEL_A]);
  const [message] = h.messages.messages.values();
  assert.equal(h.messages.messages.size, 1);
  assert.match(message.body, /Bingo/);
  assert.deepEqual(message.files, ['refuge-abc.jpg']);
  assert.ok(guilds.every(guildId => guildId === 'g1'));
});
