import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESTJSONErrorCodes } from 'discord.js';
import { UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';
import { DAY_MS, discordError, FakeHubChannel, HUB_CHANNEL, missingPermissions, unknownMessage } from '../testing/games-hub-fakes';
import { GamesHubCleanupService } from './games-hub-cleanup.service';

const NOW = Date.parse('2026-12-17T23:00:00Z');

test('supprime tous les messages, bot comme joueurs, sauf le panneau protégé par son id', async () => {
  const channel = new FakeHubChannel();
  const panelId = channel.add(3 * DAY_MS, NOW);
  for (let i = 0; i < 12; i++) channel.add(i * 60_000, NOW);
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [panelId], NOW);
  assert.deepEqual(channel.ids(), [panelId]);
  assert.deepEqual(report, { scanned: 13, deleted: 12, kept: 1, failed: 0, stoppedBy: null });
  assert.deepEqual(channel.bulkSizes, [12]);
});

test('les messages épinglés sont conservés aussi', async () => {
  const channel = new FakeHubChannel();
  const pinned = channel.add(DAY_MS, NOW, { pinned: true });
  channel.add(1000, NOW);
  channel.add(2000, NOW);
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [], NOW);
  assert.deepEqual(channel.ids(), [pinned]);
  assert.equal(report.kept, 1);
});

test('lots de 100 au plus pour les messages récents, pagination comprise', async () => {
  const channel = new FakeHubChannel();
  const panelId = channel.add(2 * DAY_MS, NOW);
  for (let i = 0; i < 250; i++) channel.add(1000 + i, NOW);
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [panelId], NOW);
  assert.deepEqual(channel.ids(), [panelId]);
  assert.deepEqual(channel.bulkSizes, [100, 100, 50]);
  assert.equal(report.deleted, 250);
  assert.equal(channel.calls.filter(call => call.startsWith('list:')).length, 3);
});

test('au-delà de 14 jours, suppression une par une ; un message récent isolé aussi', async () => {
  const channel = new FakeHubChannel();
  const panelId = channel.add(40 * DAY_MS, NOW);
  const old = [channel.add(20 * DAY_MS, NOW), channel.add(15 * DAY_MS, NOW)];
  const recent = channel.add(DAY_MS, NOW);
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [panelId], NOW);
  assert.deepEqual(channel.ids(), [panelId]);
  assert.equal(channel.bulkSizes.length, 0);
  assert.deepEqual(channel.calls.filter(call => call.startsWith('delete:')).sort(), [...old, recent].map(id => `delete:${id}`).sort());
  assert.equal(report.deleted, 3);
});

test('mélange récents et anciens : lot pour les récents, unitaire pour les anciens', async () => {
  const channel = new FakeHubChannel();
  for (let i = 0; i < 5; i++) channel.add(i * 1000, NOW);
  const old = channel.add(14 * DAY_MS, NOW);
  await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [], NOW);
  assert.deepEqual(channel.bulkSizes, [5]);
  assert.ok(channel.calls.includes(`delete:${old}`));
  assert.equal(channel.messages.length, 0);
});

test('sans la permission Gérer les messages : arrêt propre, rien ne lève, le panneau est intact', async () => {
  const channel = new FakeHubChannel();
  const panelId = channel.add(DAY_MS, NOW);
  channel.add(1000, NOW);
  channel.add(2000, NOW);
  channel.failBulk = missingPermissions();
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [panelId], NOW);
  assert.equal(report.stoppedBy, 'missing-permission');
  assert.equal(report.deleted, 0);
  assert.equal(channel.messages.length, 3);
});

test('salon introuvable : arrêt propre', async () => {
  const unknown = new FakeHubChannel();
  unknown.failList = discordError(RESTJSONErrorCodes.UnknownChannel, 404);
  assert.equal((await new GamesHubCleanupService(unknown).clean(HUB_CHANNEL, [], NOW)).stoppedBy, 'channel-unavailable');
  const notText = new FakeHubChannel();
  notText.failList = new UnsupportedPanelChannelError(HUB_CHANNEL);
  assert.equal((await new GamesHubCleanupService(notText).clean(HUB_CHANNEL, [], NOW)).stoppedBy, 'channel-unavailable');
});

test('un message déjà supprimé (404) est ignoré, une autre erreur est comptée sans tout arrêter', async () => {
  const channel = new FakeHubChannel();
  const vanished = channel.add(20 * DAY_MS, NOW);
  const broken = channel.add(19 * DAY_MS, NOW);
  const fine = channel.add(18 * DAY_MS, NOW);
  channel.failDelete.set(vanished, unknownMessage());
  channel.failDelete.set(broken, discordError(RESTJSONErrorCodes.MaximumNumberOfPinsReachedForTheChannel, 400));
  const errors: unknown[] = [];
  const report = await new GamesHubCleanupService(channel, error => errors.push(error)).clean(HUB_CHANNEL, [], NOW);
  assert.equal(report.failed, 1);
  assert.equal(report.deleted, 1);
  assert.equal(report.stoppedBy, null);
  assert.equal(errors.length, 1);
  assert.ok(!channel.ids().includes(fine));
});

test('un lot refusé est retenté message par message', async () => {
  const channel = new FakeHubChannel();
  channel.add(1000, NOW);
  channel.add(2000, NOW);
  channel.failBulk = discordError(RESTJSONErrorCodes.InvalidFormBodyOrContentType, 400);
  const report = await new GamesHubCleanupService(channel).clean(HUB_CHANNEL, [], NOW);
  assert.equal(report.deleted, 2);
  assert.equal(channel.messages.length, 0);
});

test('une panne inattendue de lecture est signalée sans lever', async () => {
  const channel = new FakeHubChannel();
  channel.failList = new Error('réseau');
  const errors: unknown[] = [];
  const report = await new GamesHubCleanupService(channel, error => errors.push(error)).clean(HUB_CHANNEL, [], NOW);
  assert.equal(report.stoppedBy, 'failed');
  assert.equal(errors.length, 1);
});
