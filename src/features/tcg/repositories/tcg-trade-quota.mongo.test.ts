import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import TcgTradeQuotaModel from '../models/tcg-trade-quota.model';
import { TcgTradeQuotaRepository as quota } from './tcg-trade-quota.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'g';
const WEEK = '2026-W52';

describe('places hebdomadaires d’échanges sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-tcg-trade-quotas-${process.pid}` });
    await TcgTradeQuotaModel.syncIndexes();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await TcgTradeQuotaModel.deleteMany({});
  });

  test('dix réservations simultanées pour trois places : exactement trois passent, sans doublon de document', async () => {
    const outcomes = await Promise.all(Array.from({ length: 10 }, (_, i) => quota.reserve(GUILD, 'ada', WEEK, `t${i}`, 3, [])));
    assert.equal(outcomes.filter(Boolean).length, 3);
    assert.equal(await TcgTradeQuotaModel.countDocuments({ guildId: GUILD, userId: 'ada', weekKey: WEEK }), 1);
    assert.equal((await quota.holders(GUILD, 'ada', WEEK)).length, 3);
  });

  test('réserver deux fois le même échange ne prend qu’une place', async () => {
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't1', 1, []), true);
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't1', 1, []), true);
    assert.deepEqual(await quota.holders(GUILD, 'ada', WEEK), ['t1']);
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't2', 1, []), false);
  });

  test('les échanges déjà conclus de la semaine comptent dans la limite', async () => {
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't3', 2, ['t1', 't2']), false);
    assert.deepEqual((await quota.holders(GUILD, 'ada', WEEK)).sort(), ['t1', 't2']);
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't2', 2, ['t1', 't2']), true);
  });

  test('rendre une place la libère, une semaine ou un membre différent ne la partage pas', async () => {
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't1', 1, []), true);
    assert.equal(await quota.reserve(GUILD, 'bob', WEEK, 't2', 1, []), true);
    assert.equal(await quota.reserve(GUILD, 'ada', '2026-W53', 't3', 1, []), true);
    await quota.release(GUILD, 'ada', WEEK, 't1');
    assert.equal(await quota.reserve(GUILD, 'ada', WEEK, 't4', 1, []), true);
    assert.deepEqual(await quota.holders(GUILD, 'ada', WEEK), ['t4']);
    assert.deepEqual(await quota.holders(GUILD, 'nobody', WEEK), []);
  });
});
