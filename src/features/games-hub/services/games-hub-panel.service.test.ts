import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, FakeHubChannel, FakePanelMessages, HUB_CHANNEL, MemoryGamesHubStore, OTHER_CHANNEL, samplePanelData } from '../testing/games-hub-fakes';
import type { GamesHubPanelData } from './games-hub-panel.view';
import { GamesHubCleanupService } from './games-hub-cleanup.service';
import { GamesHubConfigService } from './games-hub-config.service';
import { GamesHubNotConfiguredError, GamesHubPanelService } from './games-hub-panel.service';
import { withPersistentMessagesLock } from '../../../shared/discord/persistent-messages';

const GUILD = 'guild1';
let store: MemoryGamesHubStore;
let config: GamesHubConfigService;
let messages: FakePanelMessages;
let channel: FakeHubChannel;
let data: GamesHubPanelData;
let service: GamesHubPanelService;
let persistent: string[];
const steps: string[] = [];

beforeEach(() => {
  store = new MemoryGamesHubStore();
  config = new GamesHubConfigService(store);
  messages = new FakePanelMessages();
  channel = new FakeHubChannel();
  data = samplePanelData();
  steps.length = 0;
  persistent = [];
  const cleanup = new GamesHubCleanupService(channel);
  service = new GamesHubPanelService({
    config,
    messages,
    cleanup: { clean: (...args) => (steps.push('cleanup'), cleanup.clean(...args)) },
    persistentMessages: async () => persistent,
    data: async () => (steps.push('data'), data),
  });
});

test('sans salon configuré, publier refuse proprement', async () => {
  await assert.rejects(service.publishOrUpdatePanel(GUILD), GamesHubNotConfiguredError);
  await assert.rejects(service.cleanNow(GUILD), GamesHubNotConfiguredError);
  assert.deepEqual(await service.runMidnight(GUILD), { outcome: 'not-configured' });
  assert.equal(messages.messages.size, 0);
});

test('publié une fois puis édité en place, jamais en double', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  assert.equal(await service.publishOrUpdatePanel(GUILD), 'created');
  assert.equal(await service.publishOrUpdatePanel(GUILD), 'updated');
  const [first, second] = await Promise.all([service.publishOrUpdatePanel(GUILD), service.publishOrUpdatePanel(GUILD)]);
  assert.deepEqual([first, second], ['updated', 'updated']);
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 1);
  const status = await service.status(GUILD);
  assert.equal(status.published, true);
  assert.equal(status.channelId, HUB_CHANNEL);
});

test('changer de salon déplace le panneau', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  await config.update(GUILD, { channelId: OTHER_CHANNEL });
  assert.equal(await service.publishOrUpdatePanel(GUILD), 'moved');
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 0);
  assert.equal(messages.inChannel(OTHER_CHANNEL).length, 1);
});

test('panneau supprimé à la main : republié', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  messages.messages.clear();
  assert.equal(await service.publishOrUpdatePanel(GUILD), 'created');
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 1);
});

test('minuit : nettoie d’abord en protégeant le panneau, puis le réédite en place pour le nouveau jour', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  const { panel } = await config.load(GUILD);
  const now = Date.now();
  channel.add(10 * DAY_MS, now, { id: panel.messageId! });
  for (let i = 0; i < 5; i++) channel.add(i * 60_000, now);
  steps.length = 0;
  data = samplePanelData({ today: '2026-12-17' });

  const result = await service.runMidnight(GUILD);
  assert.equal(result.outcome, 'cleaned');
  assert.deepEqual(steps, ['cleanup', 'data']);
  assert.deepEqual(channel.ids(), [panel.messageId]);
  if (result.outcome === 'cleaned') {
    assert.equal(result.cleanup.deleted, 5);
    assert.equal(result.panel, 'updated');
  }
  const [, message] = messages.inChannel(HUB_CHANNEL)[0];
  assert.match(message.body, /Jeudi — aujourd'hui/);
});

test('minuit : le panneau du Refuge et les autres messages permanents du même salon survivent, les épinglés aussi', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  const { panel } = await config.load(GUILD);
  const now = Date.now();
  channel.add(3 * DAY_MS, now, { id: panel.messageId! });
  const refuge = channel.add(2 * DAY_MS, now);
  const bingoBoard = channel.add(DAY_MS, now);
  const pinned = channel.add(20 * DAY_MS, now, { pinned: true });
  const chatter = [channel.add(60_000, now), channel.add(30_000, now)];
  persistent = [refuge, bingoBoard, 'message-d-un-autre-salon'];

  const result = await service.runMidnight(GUILD);
  assert.equal(result.outcome, 'cleaned');
  assert.deepEqual(channel.ids().sort(), [panel.messageId!, refuge, bingoBoard, pinned].sort());
  assert.ok(chatter.every(id => !channel.ids().includes(id)));
  if (result.outcome === 'cleaned') assert.deepEqual([result.cleanup.deleted, result.cleanup.kept], [2, 4]);
});

test('nettoyer maintenant protège aussi les messages permanents des autres features', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  const refuge = channel.add(DAY_MS, Date.now());
  channel.add(1000, Date.now());
  persistent = [refuge];
  const { cleanup } = await service.cleanNow(GUILD);
  assert.equal(cleanup.deleted, 1);
  assert.deepEqual(channel.ids(), [refuge]);
});

test('messages permanents illisibles : minuit ne supprime rien mais rafraîchit le panneau', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  channel.add(1000, Date.now());
  const failure = new Error('base indisponible');
  service = new GamesHubPanelService({
    config,
    messages,
    cleanup: new GamesHubCleanupService(channel),
    persistentMessages: async () => {
      throw failure;
    },
    data: async () => data,
  });
  data = samplePanelData({ today: '2026-12-17' });
  assert.deepEqual(await service.runMidnight(GUILD), { outcome: 'cleanup-skipped', error: failure, panel: 'updated' });
  assert.equal(channel.messages.length, 1);
  await assert.rejects(service.cleanNow(GUILD), /base indisponible/);
});

for (const order of ['publication d’abord', 'nettoyage d’abord'] as const) {
  test(`un message permanent publié pendant le nettoyage survit (${order})`, async () => {
    await config.update(GUILD, { channelId: HUB_CHANNEL });
    const recorded: string[] = [];
    service = new GamesHubPanelService({
      config,
      messages,
      cleanup: new GamesHubCleanupService(channel),
      persistentMessages: async () => [...recorded],
      exclusive: withPersistentMessagesLock,
      data: async () => data,
    });
    const publishRecap = () =>
      withPersistentMessagesLock(async () => {
        const id = channel.add(0, Date.now());
        await new Promise(resolve => setImmediate(resolve));
        recorded.push(id);
      });
    const [, , result] =
      order === 'publication d’abord'
        ? await Promise.all([publishRecap(), Promise.resolve(), service.runMidnight(GUILD)])
        : await Promise.all([Promise.resolve(), (async () => { await new Promise(resolve => setImmediate(resolve)); await publishRecap(); })(), service.runMidnight(GUILD)]);
    assert.equal(result.outcome, 'cleaned');
    assert.equal(recorded.length, 1);
    assert.ok(channel.ids().includes(recorded[0]));
  });
}

test('minuit sans nettoyage : rien n’est supprimé, le panneau est seulement rafraîchi', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL, midnightCleanupEnabled: false });
  await service.publishOrUpdatePanel(GUILD);
  channel.add(1000, Date.now());
  data = samplePanelData({ today: '2026-12-17' });
  const result = await service.runMidnight(GUILD);
  assert.deepEqual(result, { outcome: 'refreshed', panel: 'updated' });
  assert.equal(channel.messages.length, 1);
  assert.ok(!steps.includes('cleanup'));
});

test('nettoyer maintenant : préserve le panneau et le remet à jour', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  const { panel } = await config.load(GUILD);
  channel.add(DAY_MS, Date.now(), { id: panel.messageId! });
  channel.add(1000, Date.now());
  channel.add(2000, Date.now());
  const { cleanup, panel: outcome } = await service.cleanNow(GUILD);
  assert.equal(cleanup.deleted, 2);
  assert.equal(outcome, 'updated');
  assert.deepEqual(channel.ids(), [panel.messageId]);
});

test('démarrage : réédite un panneau périmé, oublie un panneau supprimé, ignore un serveur sans panneau', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  await config.update('guild2', { channelId: OTHER_CHANNEL });
  await config.update('guild3', { channelId: OTHER_CHANNEL });
  await service.publishOrUpdatePanel('guild3');
  messages.messages.delete((await config.load('guild3')).panel.messageId!);
  data = samplePanelData({ today: '2026-12-17' });

  assert.deepEqual(await service.syncPublishedPanels(), []);
  assert.match(messages.inChannel(HUB_CHANNEL)[0][1].body, /Jeudi — aujourd'hui/);
  assert.equal((await config.load('guild3')).panel.messageId, null);
  assert.equal((await config.load('guild2')).panel.messageId, null);
  assert.equal(messages.log.filter(entry => entry.startsWith('post:')).length, 2);
});

test('un gagnant connu réédite la ligne du jour en place, sans notifier personne', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  const [[messageId, posted]] = messages.inChannel(HUB_CHANNEL);
  assert.deepEqual(posted.options?.allowedMentions, { parse: [] });
  assert.doesNotMatch(posted.body, /<@/);

  data = samplePanelData({ week: samplePanelData().week.map(day => (day.date === '2026-12-16' ? { ...day, winners: [{ userId: 'ada', rank: 1 }] } : day)) });
  assert.deepEqual(await service.syncPublishedPanels(), []);

  assert.equal(messages.inChannel(HUB_CHANNEL).length, 1);
  assert.match(messages.messages.get(messageId)!.body, /Mercredi — aujourd'hui\*\* · 💰 Juste Prix · 12h · 🏆 <@ada>/);
});

test('retirer le panneau', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  await service.publishOrUpdatePanel(GUILD);
  assert.equal(await service.removePanel(GUILD), true);
  assert.equal(await service.removePanel(GUILD), false);
  assert.equal(messages.messages.size, 0);
});

const BANNER = { name: 'jeux-abc.jpg', data: Buffer.from('jpg') };

function serviceWithBanner(canAttach: () => boolean) {
  return new GamesHubPanelService({
    config,
    messages,
    cleanup: { clean: async () => ({ scanned: 0, deleted: 0, kept: 0, failed: 0, stoppedBy: null }) },
    persistentMessages: async () => [],
    data: async () => data,
    banner: () => BANNER,
    canAttachFiles: canAttach,
  });
}

test('bannière en tête du panneau, renvoyée à chaque édition : une seule pièce jointe, jamais de doublon', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  const withBanner = serviceWithBanner(() => true);
  await withBanner.publishOrUpdatePanel(GUILD);
  data = { ...data, today: data.week[2].date };
  assert.equal(await withBanner.publishOrUpdatePanel(GUILD), 'updated');
  assert.deepEqual(await withBanner.syncPublishedPanels(), []);

  const [[, message]] = messages.inChannel(HUB_CHANNEL);
  assert.deepEqual(message.files, ['jeux-abc.jpg']);
  const [first] = JSON.parse(message.body)[0].components;
  assert.equal(first.items[0].media.url, 'attachment://jeux-abc.jpg');
  assert.equal(messages.inChannel(HUB_CHANNEL).length, 1);
});

test('sans « Joindre des fichiers », le panneau sort sans bannière ; la permission rendue, il est réédité avec', async () => {
  await config.update(GUILD, { channelId: HUB_CHANNEL });
  let canAttach = false;
  const panels = serviceWithBanner(() => canAttach);
  await panels.publishOrUpdatePanel(GUILD);
  let [[, message]] = messages.inChannel(HUB_CHANNEL);
  assert.deepEqual(message.files, []);
  assert.doesNotMatch(message.body, /attachment:\/\//);

  canAttach = true;
  assert.deepEqual(await panels.syncPublishedPanels(), []);
  [[, message]] = messages.inChannel(HUB_CHANNEL);
  assert.deepEqual(message.files, ['jeux-abc.jpg']);
  assert.match(message.body, /attachment:\/\/jeux-abc\.jpg/);
});
