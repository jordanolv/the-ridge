import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import UserMountainsModel from '../../peak-hunters/models/user-mountains.model';
import { UserMountainsRepository } from '../../peak-hunters/repositories/user-mountains.repository';
import TcgUserInventoryModel from '../../tcg/models/tcg-user-inventory.model';
import { TcgInventoryRepository } from '../../tcg/repositories/tcg-inventory.repository';
import { DEFAULT_EXPEDITION_RULES } from '../expedition.types';
import ExpeditionRunModel from '../models/expedition-run.model';
import { ExpeditionService } from '../services/expedition.service';
import { TEST_MOUNTAINS } from '../testing/expedition-fakes';
import { ExpeditionRunRepository } from './expedition-run.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'guild-expedition';
const PER_BOOSTER = 20;

describe('Expédition sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const clock = { now: Date.UTC(2026, 11, 29, 12) };
  let ids = 0;
  const rarityOf = (id: string) => TEST_MOUNTAINS.find(mountain => mountain.id === id)!.rarity;

  const service = new ExpeditionService({
    store: ExpeditionRunRepository,
    rules: async () => DEFAULT_EXPEDITION_RULES,
    collection: {
      async mountains(userId) {
        const doc = await UserMountainsRepository.getByUserId(userId);
        const owned = new Set((doc?.unlockedMountains ?? []).map(entry => entry.mountainId));
        return TEST_MOUNTAINS.map(mountain => ({ ...mountain, owned: owned.has(mountain.id) }));
      },
      owns: (userId, mountainId) => UserMountainsRepository.isUnlocked(userId, mountainId),
      unlock: (userId, mountainId, at) => UserMountainsRepository.unlockOnce(userId, mountainId, rarityOf(mountainId), at),
    },
    rewards: { credit: (userId, reward, receipt) => TcgInventoryRepository.creditRewardOnce(GUILD, userId, reward, receipt, PER_BOOSTER) },
    random: () => 0.01,
    now: () => clock.now,
    newRunId: () => `run-${process.pid}-${++ids}`,
    reportFailure: async (_run, error) => {
      throw error;
    },
  });

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-expedition-${process.pid}` });
    await Promise.all([ExpeditionRunModel.syncIndexes(), UserMountainsModel.syncIndexes(), TcgUserInventoryModel.syncIndexes()]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([ExpeditionRunModel.deleteMany({}), UserMountainsModel.deleteMany({}), TcgUserInventoryModel.deleteMany({})]);
    clock.now = Date.UTC(2026, 11, 29, 12);
  });

  test('l’index unique ne laisse partir qu’une expédition par membre, même en rafale', async () => {
    const launches = await Promise.all(Array.from({ length: 8 }, (_, index) => service.launch(GUILD, 'alice', index % 2 ? 'sentier' : 'sommet')));
    assert.equal(launches.filter(launch => launch.status === 'started').length, 1);
    assert.equal(await ExpeditionRunModel.countDocuments({ userId: 'alice' }), 1);
    assert.equal((await service.launch(GUILD, 'bob', 'falaise')).status, 'started');
  });

  test('retour : collection et anciens stocks intacts, montagne ajoutée et gains TCG versés une seule fois', async () => {
    await UserMountainsModel.create({
      userId: 'alice',
      unlockedMountains: [{ mountainId: 'Mont_Ventoux', unlockedAt: new Date(Date.UTC(2025, 0, 1)), rarity: 'common' }],
      sentierPacks: 2,
      falaisePacks: 1,
      sommetTickets: 3,
      fragments: 17,
    });
    await TcgUserInventoryModel.create({ guildId: GUILD, userId: 'alice', fragments: 15 });

    const { run } = await service.launch(GUILD, 'alice', 'sommet');
    clock.now = run.endsAt.getTime();
    const settled = await Promise.all([service.settleDue(), service.settleDue(), service.settleDue()]);
    assert.equal(settled.reduce((sum, count) => sum + count, 0), 1);
    assert.equal(await service.settle({ ...run, arrivedNew: true }), false, 'un rejeu après le retour ne fait rien');

    const collection = await UserMountainsModel.findOne({ userId: 'alice' }).lean();
    assert.deepEqual(
      collection?.unlockedMountains.map(entry => entry.mountainId),
      ['Mont_Ventoux', run.draw.mountainId],
    );
    assert.equal(collection?.unlockedMountains[0].unlockedAt.toISOString(), '2025-01-01T00:00:00.000Z');
    assert.deepEqual(
      { sentierPacks: collection?.sentierPacks, falaisePacks: collection?.falaisePacks, sommetTickets: collection?.sommetTickets, fragments: collection?.fragments },
      { sentierPacks: 2, falaisePacks: 1, sommetTickets: 3, fragments: 17 },
      'les anciens stocks restent en place pour la bascule TCG',
    );

    const inventory = await TcgUserInventoryModel.findOne({ guildId: GUILD, userId: 'alice' }).lean();
    const total = 15 + run.draw.fragments;
    assert.equal(inventory?.fragments, total % PER_BOOSTER);
    assert.equal(inventory?.transitionBoosters, Math.floor(total / PER_BOOSTER) + 1, 'palier de fragments converti et booster tiré, versés une fois');
    assert.deepEqual(inventory?.receipts, [`expedition:${run.runId}`]);
    assert.equal(await ExpeditionRunModel.countDocuments({ activeKey: { $ne: null } }), 0);
  });

  test('membre sans document : la collection est créée au retour, sans toucher aux autres membres', async () => {
    await UserMountainsModel.create({ userId: 'bob', unlockedMountains: [{ mountainId: 'Everest', unlockedAt: new Date(), rarity: 'legendary' }] });
    const { run } = await service.launch(GUILD, 'carla', 'sentier');
    clock.now = run.endsAt.getTime();
    await service.settleDue();
    assert.deepEqual((await UserMountainsModel.findOne({ userId: 'carla' }).lean())?.unlockedMountains.map(entry => entry.mountainId), [run.draw.mountainId]);
    assert.deepEqual((await UserMountainsModel.findOne({ userId: 'bob' }).lean())?.unlockedMountains.map(entry => entry.mountainId), ['Everest']);
  });
});
