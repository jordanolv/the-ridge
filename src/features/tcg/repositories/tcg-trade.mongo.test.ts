import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import TcgTradeModel from '../models/tcg-trade.model';
import type { TcgTradeStatus } from '../tcg.types';
import { TcgTradeRepository } from './tcg-trade.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'g';
const NOW = new Date('2026-12-23T12:00:00Z');
let ids = 0;

const trade = (toUserId: string, status: TcgTradeStatus, expiresInMs: number, guildId = GUILD) => {
  const id = String(++ids).padStart(24, '0');
  return {
    tradeId: id,
    guildId,
    fromUserId: 'emma',
    toUserId,
    requestId: `r-${id}`,
    offered: ['a'],
    requested: ['b'],
    status,
    createdAt: new Date(NOW.getTime() - 3_600_000),
    expiresAt: new Date(NOW.getTime() + expiresInMs),
  };
};

describe('offres reçues en attente sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-tcg-trades-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await TcgTradeModel.deleteMany({});
  });

  test('compte les offres reçues encore valables, pas les expirées ni celles déjà réglées', async () => {
    await TcgTradeModel.insertMany([
      trade('moi', 'pending', 3_600_000),
      trade('moi', 'pending', 60_000),
      trade('moi', 'pending', -1),
      trade('moi', 'accepting', 3_600_000),
      trade('moi', 'refused', 3_600_000),
      trade('bob', 'pending', 3_600_000),
      trade('moi', 'pending', 3_600_000, 'autre-serveur'),
    ]);
    assert.equal(await TcgTradeRepository.pendingIncoming(GUILD, 'moi', NOW), 2);
    assert.equal(await TcgTradeRepository.pendingIncoming(GUILD, 'personne', NOW), 0);
  });
});
