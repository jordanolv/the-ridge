import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { INITIAL_KEYS, shopAnnouncements as store } from './shop-announcement.repository';

const uri = process.env.MONGODB_TEST_URI;

test('Mongo : verrou par guilde, reprise après arrêt', { skip: !uri }, async t => {
  await mongoose.connect(uri!, { dbName: `the-ridge-test-shop-announcements-${process.pid}` });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const now = new Date();
  const claims = await Promise.all([store.claim('g', now), store.claim('g', now)]);
  assert.deepEqual(claims.filter(Boolean), [INITIAL_KEYS]);
  const itemKeys = ['ascension-skin:iron-man'];
  await store.record({ guildId: 'g', channelId: 'c', messageId: 'm', postedAt: now, itemKeys });
  const retry = new Date(+now + 301_000);
  const recovered = await store.claim('g', retry);
  assert.deepEqual(recovered, [...INITIAL_KEYS, ...itemKeys]);
  await store.finish('g', now, []);
  assert.equal(await store.claim('g', retry), null);
  await store.finish('g', retry, recovered!);
  assert.deepEqual(await store.claim('other', retry), INITIAL_KEYS);
});
