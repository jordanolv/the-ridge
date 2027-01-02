import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { INITIAL_KEYS, shopAnnouncements as store } from './shop-announcement.repository';

const uri = process.env.MONGODB_TEST_URI;

test('Mongo : verrou par guilde, reprise après arrêt et expiration atomique', { skip: !uri }, async t => {
  await mongoose.connect(uri!, { dbName: `the-ridge-test-shop-announcements-${process.pid}` });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const now = new Date();
  const expiresAt = new Date(+now + 86_400_000);
  const claims = await Promise.all([store.claim('g', now), store.claim('g', now)]);
  assert.deepEqual(claims.filter(Boolean), [INITIAL_KEYS]);
  const itemKeys = ['ascension-skin:iron-man'];
  await store.record({ guildId: 'g', channelId: 'c', messageId: 'm', postedAt: now, expiresAt, itemKeys });
  const retry = new Date(+now + 301_000);
  const recovered = await store.claim('g', retry);
  assert.deepEqual(recovered, [...INITIAL_KEYS, ...itemKeys]);
  await store.finish('g', now, []);
  assert.equal(await store.claim('g', retry), null);
  await store.finish('g', retry, recovered!);
  assert.deepEqual(await store.claim('other', retry), INITIAL_KEYS);
  assert.deepEqual(await store.due('g', new Date(+expiresAt - 1)), []);
  assert.equal((await store.due('g', expiresAt)).length, 1);
  const deletes = await Promise.all([store.claimDeletion('m', expiresAt), store.claimDeletion('m', expiresAt)]);
  assert.equal(deletes.filter(Boolean).length, 1);
  await store.finishDeletion('m', expiresAt, false);
  assert.equal(await store.claimDeletion('m', expiresAt), true);
  await store.finishDeletion('m', expiresAt, true);
  assert.deepEqual(await store.due('g', expiresAt), []);
});
