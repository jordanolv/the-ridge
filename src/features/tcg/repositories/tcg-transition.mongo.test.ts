import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BotLogModel from '../../../shared/logs/bot-log.model';
import TcgBoosterModel from '../models/tcg-booster.model';
import TcgCardModel from '../models/tcg-card.model';
import TcgConfigModel from '../models/tcg-config.model';
import TcgSetModel from '../models/tcg-set.model';
import TcgUserInventoryModel from '../models/tcg-user-inventory.model';
import { TcgTransitionService, tcgTransitionReceipt, type TcgTransitionDeps } from '../services/tcg-transition.service';
import { tcgTransitionDeps } from '../services/tcg.runtime';
import { defaultTcgBoosterSlots } from '../tcg.types';
import { TcgBoosterRepository } from './tcg-booster.repository';
import { TcgCatalogRepository } from './tcg-catalog.repository';
import { TcgInventoryRepository } from './tcg-inventory.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'guild-transition';
const RECEIPT = tcgTransitionReceipt(GUILD);
const NOW = new Date('2026-12-29T12:00:00Z');

const offlineClient = { users: { fetch: async () => Promise.reject(new Error('hors ligne')) } };

const mountains = (...ids: string[]) => ids.map(mountainId => ({ mountainId, unlockedAt: NOW, rarity: 'common' }));

const STOCKS = {
  alice: { sentierPacks: 2, falaisePacks: 1, sommetPacks: 1, sentierTickets: 3, falaiseTickets: 1, sommetTickets: 2, fragments: 47, unlockedMountains: mountains('Everest', 'Mont_Blanc') },
  bob: { sentierPacks: 1, fragments: 3, unlockedMountains: [] },
  carla: { unlockedMountains: mountains('Aneto') },
  dan: { unlockedMountains: [] },
};

const userMountains = () => mongoose.connection.collection('user_mountains');
const users = () => mongoose.connection.collection('users');

function service(overrides: Partial<TcgTransitionDeps> = {}): TcgTransitionService {
  return new TcgTransitionService({ ...tcgTransitionDeps(offlineClient), waitForPeakHuntersCutoff: async () => {}, now: () => NOW, ...overrides });
}

async function seedPlayableSet(): Promise<string> {
  const set = await TcgCatalogRepository.createSet(GUILD, {
    code: 'TRG',
    name: 'The Ridge',
    description: '',
    icon: '🏔️',
    accentColor: '#F5C451',
    boosterPrice: null,
    status: 'active',
    sortOrder: 0,
  });
  await TcgCatalogRepository.createCard(GUILD, set.id, {
    number: 1,
    title: 'Le Camp',
    subtitle: null,
    categoryLabel: 'REF',
    rarity: 'rare',
    fullArt: false,
    flavorText: '',
    quote: null,
    accentColor: null,
    artistCredit: null,
    imageAssetId: null,
    imageFocusY: 20,
    customOverlayAssetId: null,
    customOverlayHidesText: false,
  });
  return set.id;
}

async function seedStandardBooster(setId: string, price: number | null): Promise<void> {
  await TcgBoosterRepository.create(GUILD, {
    name: 'Première ascension',
    description: '',
    icon: '🃏',
    accentColor: '#4DB2F0',
    kind: 'standard',
    status: 'active',
    featured: false,
    setIds: [setId],
    price,
    sortOrder: 0,
    slots: defaultTcgBoosterSlots(),
  });
}

async function money(userId: string): Promise<number | null> {
  const user = await users().findOne({ discordId: userId });
  return user ? (user.profil?.money ?? 0) : null;
}

const transitionBoosters = async (userId: string) =>
  (await TcgUserInventoryModel.findOne({ guildId: GUILD, userId }).lean())?.transitionBoosters ?? 0;

const mintLogs = () => BotLogModel.countDocuments({ kind: 'economy', flow: 'mint', ref: RECEIPT });

describe('bascule Peak Hunters → TCG sur une vraie Mongo, données fictives', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-tcg-transition-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    await Promise.all([TcgSetModel.init(), TcgCardModel.init(), TcgBoosterModel.init(), TcgConfigModel.init(), TcgUserInventoryModel.init()]);
    await userMountains().insertMany(Object.entries(STOCKS).map(([userId, stock]) => ({ userId, ...stock })));
    await users().insertMany([
      { discordId: 'alice', name: 'alice', profil: { money: 100, exp: 0, lvl: 1 } },
      { discordId: 'bob', name: 'bob', profil: { money: 0, exp: 0, lvl: 1 } },
    ]);
  });

  test('sans booster standard en vente, rien n’est touché : ni coupure de Peak Hunters, ni conversion', async () => {
    const setId = await seedPlayableSet();
    await seedStandardBooster(setId, null);

    const preview = await service().preview(GUILD);
    assert.deepEqual(preview.prerequisites, { activeSets: 1, playableCards: 1, freeChoiceBoosters: 0, ready: false });

    const result = await service().activate(GUILD);
    assert.equal(result.ok === false && result.status, 409);
    assert.equal(await TcgCatalogRepository.peakHuntersRetired(GUILD), false);
    assert.equal((await userMountains().findOne({ userId: 'alice' }))!.sentierPacks, 2);
    assert.equal(await money('alice'), 100);
    assert.equal(await mintLogs(), 0);
  });

  test('stocks convertis une seule fois, montagnes gardées, un booster par membre qui a une montagne ; relancer ne verse rien', async () => {
    await seedStandardBooster(await seedPlayableSet(), 25);

    const preview = await service().preview(GUILD);
    assert.equal(preview.prerequisites.ready, true);
    assert.equal(preview.membersWithStock, 2);
    assert.equal(preview.totalMoney, 196);
    assert.equal(preview.transitionBoosters, 2);

    const first = await service().activate(GUILD);
    assert.ok(first.ok);
    assert.deepEqual(first.data, { enabled: true, processed: 3, moneyMinted: 196, boostersCredited: 2, failures: [] });

    assert.equal(await money('alice'), 100 + 181);
    assert.equal(await money('bob'), 15);
    assert.equal(await money('carla'), null);
    assert.equal(await mintLogs(), 2);

    const alice = (await userMountains().findOne({ userId: 'alice' }))!;
    for (const field of ['sentierPacks', 'falaisePacks', 'sommetPacks', 'sentierTickets', 'falaiseTickets', 'sommetTickets', 'fragments']) {
      assert.equal(alice[field], 0, field);
    }
    assert.deepEqual(alice.unlockedMountains.map((mountain: { mountainId: string }) => mountain.mountainId), ['Everest', 'Mont_Blanc']);
    assert.equal(alice.stockConversions.length, 1);
    assert.equal(alice.stockConversions[0].receipt, RECEIPT);
    assert.equal((await userMountains().findOne({ userId: 'carla' }))!.unlockedMountains.length, 1);

    assert.equal(await transitionBoosters('alice'), 1);
    assert.equal(await transitionBoosters('carla'), 1);
    assert.equal(await transitionBoosters('bob'), 0);
    assert.equal(await transitionBoosters('dan'), 0);

    const config = await TcgCatalogRepository.config(GUILD);
    assert.equal(config.enabled, true);
    assert.equal(config.transitionDoneAt, NOW.toISOString());

    await userMountains().updateOne({ userId: 'alice' }, { $set: { sentierPacks: 4 } });
    const second = await service().activate(GUILD);
    assert.ok(second.ok);
    assert.equal(await money('alice'), 100 + 181);
    assert.equal(await money('bob'), 15);
    assert.equal(await mintLogs(), 2);
    assert.equal(await transitionBoosters('alice'), 1);
    assert.equal(await transitionBoosters('carla'), 1);
    assert.equal((await userMountains().findOne({ userId: 'alice' }))!.sentierPacks, 4);
  });

  test('gains d’Expédition versés avant la bascule : fragments, boosters et montagnes restent acquis, rien n’est versé deux fois', async () => {
    await seedStandardBooster(await seedPlayableSet(), 25);
    const { fragmentsPerBooster } = await TcgCatalogRepository.config(GUILD);
    await userMountains().insertOne({ userId: 'erin', unlockedMountains: mountains('Mont_Ventoux', 'Pic_du_Midi') });
    assert.equal(await TcgInventoryRepository.creditRewardOnce(GUILD, 'erin', { fragments: 3, boosters: 1 }, 'expedition:run-1', fragmentsPerBooster), true);
    assert.equal(await TcgInventoryRepository.creditRewardOnce(GUILD, 'alice', { fragments: 7, boosters: 0 }, 'expedition:run-2', fragmentsPerBooster), true);

    const result = await service().activate(GUILD);
    assert.ok(result.ok);
    assert.equal(result.data.enabled, true);

    const erin = (await TcgUserInventoryModel.findOne({ guildId: GUILD, userId: 'erin' }).lean())!;
    assert.equal(erin.fragments, 3);
    assert.equal(erin.transitionBoosters, 2, 'booster d’Expédition gardé, booster de bascule ajouté');
    assert.deepEqual([...erin.receipts].sort(), ['expedition:run-1', RECEIPT].sort());
    assert.deepEqual(
      (await userMountains().findOne({ userId: 'erin' }))!.unlockedMountains.map((mountain: { mountainId: string }) => mountain.mountainId),
      ['Mont_Ventoux', 'Pic_du_Midi'],
    );
    const alice = (await TcgUserInventoryModel.findOne({ guildId: GUILD, userId: 'alice' }).lean())!;
    assert.equal(alice.fragments, 7);
    assert.equal(alice.transitionBoosters, 1);

    assert.equal(await TcgInventoryRepository.creditRewardOnce(GUILD, 'erin', { fragments: 3, boosters: 1 }, 'expedition:run-1', fragmentsPerBooster), false, 'un retour rejoué après la bascule ne verse rien');
    assert.equal(await TcgInventoryRepository.creditRewardOnce(GUILD, 'erin', { fragments: 2, boosters: 0 }, 'expedition:run-3', fragmentsPerBooster), true);
    const after = (await TcgUserInventoryModel.findOne({ guildId: GUILD, userId: 'erin' }).lean())!;
    assert.deepEqual({ fragments: after.fragments, transitionBoosters: after.transitionBoosters }, { fragments: 5, transitionBoosters: 2 });
  });

  test('un versement en échec laisse le TCG coupé ; la reprise verse le reste une seule fois, sans reconvertir', async () => {
    await seedStandardBooster(await seedPlayableSet(), 25);
    const deps = tcgTransitionDeps(offlineClient);

    const interrupted = await service({
      mintOnce: async (userId, amount, reason, receipt) => {
        if (userId === 'bob') throw new Error('Mongo indisponible');
        await deps.mintOnce(userId, amount, reason, receipt);
      },
    }).activate(GUILD);
    assert.ok(interrupted.ok);
    assert.equal(interrupted.data.enabled, false);
    assert.deepEqual(interrupted.data.failures.map(failure => failure.userId), ['bob']);
    assert.equal((await TcgCatalogRepository.config(GUILD)).enabled, false);
    assert.equal(await TcgCatalogRepository.peakHuntersRetired(GUILD), true);
    assert.equal((await userMountains().findOne({ userId: 'bob' }))!.sentierPacks, 0);
    assert.equal(await money('bob'), 0);
    assert.equal(await money('alice'), 100 + 181);

    const resumed = await service().activate(GUILD);
    assert.ok(resumed.ok);
    assert.equal(resumed.data.enabled, true);
    assert.equal(await money('alice'), 100 + 181);
    assert.equal(await money('bob'), 15);
    assert.equal(await mintLogs(), 2);
    assert.equal(await transitionBoosters('alice'), 1);
  });
});
