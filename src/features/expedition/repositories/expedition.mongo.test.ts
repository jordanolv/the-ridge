import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { mongoExpeditionWorld } from '../../../shared/testing/expedition-mongo';
import { DEFAULT_EXPEDITION_RULES } from '../expedition.types';
import ExpeditionRunModel from '../models/expedition-run.model';
import { EXPEDITION_PAYMENT_GRACE_MS, ExpeditionService, type ExpeditionDeps } from '../services/expedition.service';
import { expeditionWallet } from '../services/expedition.runtime';
import { TEST_MOUNTAINS } from '../testing/expedition-fakes';
import { ExpeditionRunRepository } from './expedition-run.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'guild-expedition';
const PER_BOOSTER = 20;

describe('Expédition sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const clock = { now: Date.UTC(2026, 11, 29, 12) };
  let ids = 0;
  const world = mongoExpeditionWorld(GUILD, TEST_MOUNTAINS, PER_BOOSTER);

  const deps = (overrides: Partial<ExpeditionDeps> = {}): ExpeditionDeps => ({
    store: ExpeditionRunRepository,
    wallet: expeditionWallet,
    chargePrices: false,
    rules: async () => DEFAULT_EXPEDITION_RULES,
    collection: world.collection,
    rewards: world.rewards,
    random: () => 0.01,
    now: () => clock.now,
    newRunId: () => `run-${process.pid}-${++ids}`,
    reportFailure: async (_run, error) => {
      throw error;
    },
    ...overrides,
  });
  const service = new ExpeditionService(deps());
  const charging = new ExpeditionService(deps({ chargePrices: true }));

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-expedition-${process.pid}` });
    await Promise.all([ExpeditionRunModel.syncIndexes(), world.syncIndexes()]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([ExpeditionRunModel.deleteMany({}), world.clear()]);
    clock.now = Date.UTC(2026, 11, 29, 12);
  });

  test('l’index unique ne laisse partir qu’une expédition par membre, même en rafale', async () => {
    const launches = await Promise.all(Array.from({ length: 8 }, (_, index) => service.launch(GUILD, 'alice', index % 2 ? 'sentier' : 'sommet')));
    assert.equal(launches.filter(launch => launch.status === 'started').length, 1);
    assert.equal(await ExpeditionRunModel.countDocuments({ userId: 'alice' }), 1);
    assert.equal((await service.launch(GUILD, 'bob', 'falaise')).status, 'started');
  });

  test('retour : collection et anciens stocks intacts, montagne ajoutée et gains TCG versés une seule fois', async () => {
    await world.seedCollection({
      userId: 'alice',
      unlockedMountains: [{ mountainId: 'Mont_Ventoux', unlockedAt: new Date(Date.UTC(2025, 0, 1)), rarity: 'common' }],
      sentierPacks: 2,
      falaisePacks: 1,
      sommetTickets: 3,
      fragments: 17,
    });
    await world.seedInventory('alice', 15);

    const { run } = await service.launch(GUILD, 'alice', 'sommet');
    clock.now = run.endsAt.getTime();
    const settled = await Promise.all([service.settleDue(), service.settleDue(), service.settleDue()]);
    assert.equal(settled.reduce((sum, count) => sum + count, 0), 1);
    assert.equal(await service.settle({ ...run, arrivedNew: true }), false, 'un rejeu après le retour ne fait rien');

    const collection = await world.collectionOf('alice');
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

    const inventory = await world.inventoryOf('alice');
    const total = 15 + run.draw.fragments;
    assert.equal(inventory?.fragments, total % PER_BOOSTER);
    assert.equal(inventory?.transitionBoosters, Math.floor(total / PER_BOOSTER) + 1, 'palier de fragments converti et booster tiré, versés une fois');
    assert.deepEqual(inventory?.receipts, [`expedition:${run.runId}`]);
    assert.equal(await ExpeditionRunModel.countDocuments({ activeKey: { $ne: null } }), 0);
  });

  test('membre sans document : la collection est créée au retour, sans toucher aux autres membres', async () => {
    await world.seedCollection({ userId: 'bob', unlockedMountains: [{ mountainId: 'Everest', unlockedAt: new Date(), rarity: 'legendary' }] });
    const { run } = await service.launch(GUILD, 'carla', 'sentier');
    clock.now = run.endsAt.getTime();
    await service.settleDue();
    assert.deepEqual((await world.collectionOf('carla'))?.unlockedMountains.map(entry => entry.mountainId), [run.draw.mountainId]);
    assert.deepEqual((await world.collectionOf('bob'))?.unlockedMountains.map(entry => entry.mountainId), ['Everest']);
  });

  test('débit coupé : un départ ne touche pas au solde', async () => {
    await world.seedPlayer('alice', 100);
    assert.equal((await service.launch(GUILD, 'alice', 'sommet')).status, 'started');
    assert.equal(await world.moneyOf('alice'), 100);
    assert.deepEqual(await world.debitReceiptsOf('alice'), []);
    assert.equal((await world.burnLogs('alice')).length, 0);
  });

  test('débit de test en rafale : un seul départ, un seul débit et un seul journal, solde jamais négatif', async () => {
    await world.seedPlayer('alice', 60);
    const launches = await Promise.all(Array.from({ length: 8 }, (_, index) => charging.launch(GUILD, 'alice', index % 2 ? 'falaise' : 'sommet')));
    const started = launches.filter(launch => launch.status === 'started');
    assert.equal(started.length, 1);
    const run = 'run' in started[0] ? started[0].run : null;
    assert.ok(run);
    assert.equal(await world.moneyOf('alice'), 60 - run.price);
    assert.deepEqual(await world.debitReceiptsOf('alice'), [`expedition:${run.runId}:depart`]);
    const logs = await world.burnLogs('alice');
    assert.deepEqual(logs.map(log => [log.amount, log.ref]), [[-run.price, `expedition:${run.runId}:depart`]]);
    assert.equal(await ExpeditionRunModel.countDocuments({ status: 'active' }), 1);
  });

  test('solde insuffisant : refus, solde intact, départ annulé et emplacement libre', async () => {
    await world.seedPlayer('bob', 5);
    assert.deepEqual(await charging.launch(GUILD, 'bob', 'sentier'), { status: 'funds', category: 'sentier', price: 10, balance: 5 });
    assert.equal(await world.moneyOf('bob'), 5);
    assert.equal(await ExpeditionRunModel.countDocuments({ userId: 'bob', status: 'cancelled', cancelReason: 'funds', activeKey: null }), 1);
    assert.equal(await charging.active(GUILD, 'bob'), null);
    assert.equal((await charging.launch(GUILD, 'carla', 'sentier')).status, 'funds', 'membre sans compte : refusé, rien créé');
    assert.equal(await world.moneyOf('carla'), undefined);
  });

  test('réservation sans débit (crash) : la reprise annule, puis un débit en vol est refusé', async () => {
    await world.seedPlayer('alice', 100);
    const crashing = new ExpeditionService(deps({ chargePrices: true, wallet: { ...expeditionWallet, debit: async () => Promise.reject(new Error('processus tué')) } }));
    await assert.rejects(crashing.launch(GUILD, 'alice', 'sommet'));
    const run = (await ExpeditionRunModel.findOne({ userId: 'alice' }).lean())!;
    assert.equal(run.status, 'paying');

    clock.now += EXPEDITION_PAYMENT_GRACE_MS;
    assert.equal(await charging.reconcilePayments(), 1);
    assert.equal((await ExpeditionRunModel.findOne({ runId: run.runId }).lean())?.status, 'cancelled');
    assert.equal(await expeditionWallet.debit('alice', 50, run.runId), 'voided');
    assert.equal(await world.moneyOf('alice'), 100);
    assert.deepEqual(await world.debitReceiptsOf('alice'), [`expedition:${run.runId}:annule`]);
    assert.equal(await charging.active(GUILD, 'alice'), null);
  });

  test('débit passé, acquittement perdu : la reprise confirme le départ sans second débit, journal écrit une fois', async () => {
    await world.seedPlayer('alice', 100);
    const lossy = new ExpeditionService(
      deps({
        chargePrices: true,
        wallet: {
          ...expeditionWallet,
          debit: async (userId, amount, runId) => {
            await expeditionWallet.debit(userId, amount, runId);
            throw new Error('acquittement perdu');
          },
        },
      }),
    );
    await assert.rejects(lossy.launch(GUILD, 'alice', 'falaise'));
    assert.equal(await world.moneyOf('alice'), 80);
    assert.equal((await charging.launch(GUILD, 'alice', 'sentier')).status, 'busy');

    clock.now += EXPEDITION_PAYMENT_GRACE_MS;
    await Promise.all([charging.reconcilePayments(), charging.reconcilePayments()]);
    const run = (await ExpeditionRunModel.findOne({ userId: 'alice' }).lean())!;
    assert.equal(run.status, 'active');
    clock.now += EXPEDITION_PAYMENT_GRACE_MS;
    await charging.reconcilePayments();
    await charging.reconcilePayments();
    assert.equal(await world.moneyOf('alice'), 80);
    assert.equal((await world.burnLogs('alice')).length, 1);
    assert.equal((await ExpeditionRunModel.findOne({ runId: run.runId }).lean())?.paymentLogged, true);
  });
});
