import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeGiftChannelMessages, MemoryChristmasGiftMessages } from '../testing/christmas-gift-fakes';
import { ChristmasGiftMessageService, ChristmasGiftRefugeMissingError } from './christmas-gift-message.service';
import { christmasGiftMessage } from './christmas-gift.views';
import { christmasWindow } from './christmas-window';

function setup() {
  const store = new MemoryChristmasGiftMessages();
  const messages = new FakeGiftChannelMessages();
  let refuge: string | null = 'refuge';
  let now = new Date('2026-12-24T22:00:00Z');
  const service = new ChristmasGiftMessageService({
    store,
    messages,
    refugeChannelId: async () => refuge,
    data: async () => ({ window: christmasWindow(now), openings: 3 }),
    render: christmasGiftMessage,
  });
  return { service, store, messages, setRefuge: (id: string | null) => (refuge = id), setNow: (date: Date) => (now = date) };
}

test('message dédié : publié à part, actualisé au changement de phase, déplacé avec le Refuge, retiré', async () => {
  const { service, store, messages, setRefuge, setNow } = setup();
  assert.equal(await service.publishOrUpdate('g'), 'created');
  const first = await store.find('g');
  assert.equal(first.channelId, 'refuge');
  assert.equal(await service.refresh('g'), 'unchanged');

  setNow(new Date('2026-12-24T23:00:00Z'));
  assert.equal(await service.refresh('g'), 'updated');
  assert.match(messages.messages.get(first.messageId!)!.body, /Joyeux Noël/);

  setRefuge('nouveau-refuge');
  assert.equal((await service.status('g')).upToDate, false);
  assert.equal(await service.publishOrUpdate('g'), 'moved');
  assert.equal(messages.messages.has(first.messageId!), false);
  assert.equal((await store.find('g')).channelId, 'nouveau-refuge');

  assert.equal(await service.remove('g'), true);
  assert.equal(messages.messages.size, 0);
  assert.equal((await service.status('g')).published, false);
});

test('sans salon du Refuge, rien n’est publié', async () => {
  const { service, setRefuge, messages } = setup();
  setRefuge(null);
  await assert.rejects(service.publishOrUpdate('g'), ChristmasGiftRefugeMissingError);
  assert.equal(messages.messages.size, 0);
});
