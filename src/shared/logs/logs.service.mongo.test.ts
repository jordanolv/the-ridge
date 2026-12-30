import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BotLogModel from './bot-log.model';
import { LogService } from './logs.service';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const economyOf = (userId: string) => BotLogModel.find({ kind: 'economy', userId }).lean();

describe('journal économie rejouable sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-bot-logs-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await BotLogModel.deleteMany({});
  });

  test('écritures simultanées de la même référence : une seule entrée, montant et flux intacts', async () => {
    await Promise.all(Array.from({ length: 8 }, () => LogService.economyOnce('ada', -750, 'Boutique — Design 2026', 'shop', 'burn', 'shop:r1')));
    const entries = await economyOf('ada');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].amount, -750);
    assert.equal(entries[0].flow, 'burn');
    assert.equal(entries[0].ref, 'shop:r1');
    assert.ok(entries[0].createdAt instanceof Date);
  });

  test('une entrée déjà écrite par l’ancien chemin n’est pas doublée', async () => {
    await LogService.economy('ada', -750, 'Boutique — Design 2026', 'shop', 'burn', 'shop:legacy');
    await LogService.economyOnce('ada', -750, 'Boutique — Design 2026', 'shop', 'burn', 'shop:legacy');
    assert.equal((await economyOf('ada')).length, 1);
  });

  test('membre, flux ou référence différents : entrées distinctes', async () => {
    await LogService.economyOnce('ada', -750, 'achat', 'shop', 'burn', 'shop:r1');
    await LogService.economyOnce('bob', -750, 'achat', 'shop', 'burn', 'shop:r1');
    await LogService.economyOnce('ada', 750, 'remboursement', 'shop', 'mint', 'shop:r1');
    await LogService.economyOnce('ada', -50, 'achat', 'shop', 'burn', 'shop:r2');
    assert.equal((await economyOf('ada')).length, 3);
    assert.equal((await economyOf('bob')).length, 1);
    assert.equal(await LogService.hasEconomyRef('ada', 'shop:r2', 'burn'), true);
  });
});
