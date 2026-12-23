import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { defaultTcgBoosterSlots } from '../tcg.types';
import TcgBoosterOpeningModel from '../models/tcg-booster-opening.model';
import TcgUserInventoryModel from '../models/tcg-user-inventory.model';
import { STALE_OPENING_MS, TcgOpeningService } from '../services/tcg-opening.service';
import { TcgInventoryRepository } from './tcg-inventory.repository';
import { TcgOpeningRepository } from './tcg-opening.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'g';
const USER = 'alice';
const BOOSTER = 'b'.repeat(24);

function openingWorld() {
  let now = Date.now();
  let ids = 0;
  const service = new TcgOpeningService({
    store: TcgOpeningRepository,
    inventory: TcgInventoryRepository,
    isEnabled: async () => true,
    openableBooster: async (_guildId, boosterId) =>
      boosterId === BOOSTER ? { id: BOOSTER, freeChoice: true, slots: defaultTcgBoosterSlots(), pool: [{ id: 'seule', rarity: 'common' }] } : null,
    random: () => 0,
    now: () => now,
    newOpeningId: () => `ouverture-${process.pid}-${++ids}`,
  });
  return { service, advance: (ms: number) => (now += ms), at: () => new Date(now) };
}

const inventory = () => TcgUserInventoryModel.findOne({ guildId: GUILD, userId: USER }).lean().orFail();

describe('ouverture de booster sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-tcg-${process.pid}` });
    await Promise.all([TcgUserInventoryModel.init(), TcgBoosterOpeningModel.init()]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([TcgUserInventoryModel.deleteMany({}), TcgBoosterOpeningModel.deleteMany({})]);
  });

  test('débit, cartes et reçu en une écriture ; seule la première occurrence est nouvelle ; un rejeu ne débite rien', async () => {
    const w = openingWorld();
    await TcgInventoryRepository.creditFreeBoosters(GUILD, USER, 1);
    const request = { guildId: GUILD, userId: USER, boosterId: BOOSTER, source: 'transition' as const, requestId: 'demande-unique' };

    const opened = await w.service.open(request);
    assert.equal(opened.status, 'opened');
    assert.deepEqual(opened.status === 'opened' && opened.opening.cards.map(card => card.isNew), [true, false, false, false, false]);

    const replay = await w.service.open(request);
    assert.ok(replay.status === 'opened' && replay.replayed);
    assert.deepEqual(replay.opening.cards.map(card => card.isNew), [true, false, false, false, false]);

    const row = await inventory();
    assert.equal(row.transitionBoosters, 0);
    assert.equal(row.revision, 1);
    assert.deepEqual(row.cards.map(card => [card.cardId, card.count]), [['seule', 5]]);
    assert.equal(row.openings.length, 1);
    assert.deepEqual(row.openings[0].cards.map(card => card.firstCopy), [true, false, false, false, false]);
  });

  test('deux ouvertures restées en reprise pour un seul booster : la première aboutit, la seconde est refusée sans débit', async () => {
    const w = openingWorld();
    await TcgInventoryRepository.creditFreeBoosters(GUILD, USER, 1);
    const cards = Array.from({ length: 5 }, () => ({ cardId: 'seule', rarity: 'common' as const, isNew: false }));
    for (const requestId of ['coincee-1', 'coincee-2']) {
      const reservation = { guildId: GUILD, userId: USER, boosterId: BOOSTER, source: 'transition' as const, requestId, openingId: `reprise-${requestId}`, cards, createdAt: w.at() };
      assert.equal(await TcgOpeningRepository.reserve(reservation), null);
      w.advance(1);
    }

    w.advance(STALE_OPENING_MS + 1);
    assert.equal(await w.service.recoverStale(), 2);
    assert.equal(await w.service.recoverStale(), 0);

    const [first, second] = await Promise.all(['reprise-coincee-1', 'reprise-coincee-2'].map(id => TcgOpeningRepository.find(id)));
    assert.equal(first?.state, 'opened');
    assert.deepEqual(first?.cards.map(card => card.isNew), [true, false, false, false, false]);
    assert.equal(second?.state, 'refused');
    assert.equal(second?.refusal, 'no-booster');

    const row = await inventory();
    assert.equal(row.transitionBoosters, 0);
    assert.deepEqual(row.cards.map(card => [card.cardId, card.count]), [['seule', 5]]);
    assert.deepEqual(row.openings.map(receipt => receipt.requestId), ['coincee-1']);
  });
});
