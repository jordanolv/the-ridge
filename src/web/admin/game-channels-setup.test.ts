import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupGameChannels, type GameChannelsSetup } from './game-channels-setup';

function recordingSetup(hubChannelId: string | null) {
  const calls: { updateAnnounceChannels: unknown[]; setupForum: unknown[] } = { updateAnnounceChannels: [], setupForum: [] };
  const setup: GameChannelsSetup = {
    hubChannelId: async () => hubChannelId,
    updateAnnounceChannels: async (channels) => void calls.updateAnnounceChannels.push(channels),
    setupForum: async (options) => void calls.setupForum.push(options),
  };
  return { setup, calls };
}

test('salon des jeux configuré : annonces et planning mis à jour, forum jamais (re)créé', async () => {
  const { setup, calls } = recordingSetup('111111111111111111');
  const result = await setupGameChannels(setup, {
    forumChannelId: '222222222222222222',
    announceChannelId: '333333333333333333',
    scheduleChannelId: '',
  });
  assert.deepEqual(result, { ok: true, data: { ok: true } });
  assert.deepEqual(calls.setupForum, []);
  assert.deepEqual(calls.updateAnnounceChannels, [{ announceChannelId: '333333333333333333', scheduleChannelId: null }]);
});

test('sans salon des jeux : le setup du forum reste le comportement par défaut', async () => {
  const { setup, calls } = recordingSetup(null);
  await setupGameChannels(setup, { forumChannelId: '222222222222222222', announceChannelId: '333333333333333333' });
  assert.deepEqual(calls.updateAnnounceChannels, []);
  assert.deepEqual(calls.setupForum, [
    { announceChannelId: '333333333333333333', scheduleChannelId: null, forumChannelId: '222222222222222222' },
  ]);
});
