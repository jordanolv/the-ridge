import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import type { ActivityViewDefinition } from '../activity-views';
import { ActivityPanelService, type ActivityPanelMessages, type ActivityPanelRecord, type ActivityPanelStore } from './activity-panel.service';
import { activityPanel } from './activity-panel.view';

const view = (id: string, order: number): ActivityViewDefinition => ({ id, label: id, emoji: '⛺', order });

function harness(initialViews = [view('home', 0), view('packs', 10)]) {
  let views = initialViews;
  const records = new Map<string, ActivityPanelRecord>();
  const messages = new Map<string, string>();
  const log: string[] = [];
  const lockedChannels = new Set<string>();
  let ids = 0;

  const store: ActivityPanelStore = {
    find: async channelId => records.get(channelId) ?? null,
    all: async () => [...records.values()],
    save: async record => void records.set(record.channelId, record),
    remove: async channelId => void records.delete(channelId),
  };
  const gateway: ActivityPanelMessages = {
    async post(channelId, panel) {
      await new Promise(resolve => setImmediate(resolve));
      const id = `m${++ids}`;
      messages.set(id, JSON.stringify(panel.toJSON()));
      log.push(`post:${channelId}`);
      return id;
    },
    async edit(channelId, messageId, panel) {
      log.push(`edit:${channelId}`);
      if (lockedChannels.has(channelId)) throw new Error('Missing Access');
      if (!messages.has(messageId)) return false;
      messages.set(messageId, JSON.stringify(panel.toJSON()));
      return true;
    },
    async delete(channelId, messageId) {
      log.push(`delete:${channelId}`);
      messages.delete(messageId);
    },
  };
  const service = new ActivityPanelService({ store, messages: gateway, panel: () => activityPanel(views) });
  return { service, records, messages, log, lockedChannels, setViews: (next: ActivityViewDefinition[]) => (views = next) };
}

test('republier dans un salon édite le panneau existant au lieu d’en poster un second', async () => {
  const h = harness();
  assert.equal(await h.service.publish('g1', 'c1'), 'created');
  assert.equal(await h.service.publish('g1', 'c1'), 'updated');
  assert.deepEqual(h.log, ['post:c1', 'edit:c1']);
  assert.equal(h.messages.size, 1);
});

test('deux publications simultanées ne laissent qu’un message', async () => {
  const h = harness();
  const outcomes = await Promise.all([h.service.publish('g1', 'c1'), h.service.publish('g1', 'c1')]);
  assert.deepEqual(outcomes, ['created', 'updated']);
  assert.equal(h.messages.size, 1);
});

test('panneau supprimé à la main : la publication suivante le recrée', async () => {
  const h = harness();
  await h.service.publish('g1', 'c1');
  h.messages.clear();
  assert.equal(await h.service.publish('g1', 'c1'), 'created');
  assert.equal(h.records.get('c1')?.messageId, 'm2');
});

test('retirer supprime le message et l’enregistrement', async () => {
  const h = harness();
  assert.equal(await h.service.remove('c1'), false);
  await h.service.publish('g1', 'c1');
  assert.equal(await h.service.remove('c1'), true);
  assert.equal(h.messages.size, 0);
  assert.equal(h.records.size, 0);
});

test('au démarrage, seuls les panneaux dont les vues ont changé sont édités ; les disparus sont oubliés', async () => {
  const h = harness();
  await h.service.publish('g1', 'c1');
  await h.service.publish('g1', 'c2');
  h.log.length = 0;

  await h.service.refreshAll();
  assert.deepEqual(h.log, []);

  h.setViews([view('home', 0), view('packs', 10), view('stats', 30)]);
  h.messages.delete(h.records.get('c2')!.messageId);
  await h.service.refreshAll();
  assert.deepEqual(h.log.sort(), ['edit:c1', 'edit:c2']);
  assert.ok(h.records.has('c1'));
  assert.ok(!h.records.has('c2'));
  assert.ok(h.messages.get(h.records.get('c1')!.messageId)!.includes('activity:open:stats'));
});

test('un panneau republié pendant le rafraîchissement du démarrage n’est pas oublié', async () => {
  const h = harness();
  await h.service.publish('g1', 'c1');
  h.messages.clear();
  h.setViews([view('home', 0), view('stats', 30)]);

  const listed = h.service.refreshAll();
  const republished = h.service.publish('g1', 'c1');
  await Promise.all([listed, republished]);

  const record = h.records.get('c1');
  assert.ok(record, 'le panneau republié doit rester enregistré');
  assert.ok(h.messages.has(record.messageId));
  assert.equal(h.messages.size, 1);
});

test('un salon devenu inaccessible n’empêche pas de mettre à jour les panneaux suivants', async () => {
  const h = harness();
  await h.service.publish('g1', 'c-ferme');
  await h.service.publish('g1', 'c-ouvert');
  const before = h.records.get('c-ferme')!;
  h.lockedChannels.add('c-ferme');
  h.setViews([view('home', 0), view('stats', 30)]);

  const failures = await h.service.refreshAll();

  assert.deepEqual(failures.map(failure => [failure.channelId, (failure.error as Error).message]), [['c-ferme', 'Missing Access']]);
  assert.deepEqual(h.records.get('c-ferme'), before);
  assert.ok(h.messages.get(h.records.get('c-ouvert')!.messageId)!.includes('activity:open:stats'));
  assert.notEqual(h.records.get('c-ouvert')!.signature, before.signature);

  h.lockedChannels.clear();
  assert.deepEqual(await h.service.refreshAll(), []);
  assert.ok(h.messages.get(before.messageId)!.includes('activity:open:stats'));
});

test('un bouton par vue, cinq par rangée', () => {
  const views = Array.from({ length: 7 }, (_, i) => view(`vue-${String.fromCharCode(97 + i)}`, i));
  const panel = activityPanel(views).toJSON();
  const rows = panel.components.filter(component => component.type === ComponentType.ActionRow);
  assert.deepEqual(
    rows.map(row => ('components' in row ? row.components.length : 0)),
    [5, 2],
  );
});
