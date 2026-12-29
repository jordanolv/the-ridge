import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expeditionWorld } from '../testing/expedition-fakes';
import { EXPEDITION_PAYMENT_GRACE_MS } from './expedition.service';

const GUILD = 'guild-1';

test('débit coupé (production) : départ gratuit, solde intact, rien au journal', async () => {
  const world = expeditionWorld();
  world.wallet.money.set('alice', 100);
  const launch = await world.service.launch(GUILD, 'alice', 'sommet');
  assert.equal(launch.status, 'started');
  assert.ok('run' in launch);
  assert.equal(launch.run.price, 0);
  assert.equal(launch.run.status, 'active');
  assert.equal(world.wallet.money.get('alice'), 100);
  assert.equal(world.wallet.receipts.size, 0);
  assert.deepEqual(world.wallet.burns, []);
});

test('débit de test : chaque catégorie débite son tarif une fois, au départ, et l’inscrit au journal', async () => {
  for (const [category, price] of [['sentier', 10], ['falaise', 20], ['sommet', 50]] as const) {
    const world = expeditionWorld({ chargePrices: true });
    world.wallet.money.set('alice', 100);
    const launch = await world.service.launch(GUILD, 'alice', category);
    assert.ok('run' in launch && launch.status === 'started', category);
    assert.equal(launch.run.price, price);
    assert.equal(launch.run.status, 'active');
    assert.ok(launch.run.paidAt);
    assert.equal(world.wallet.money.get('alice'), 100 - price);
    assert.deepEqual(world.wallet.burns, [{ userId: 'alice', amount: price, runId: launch.run.runId }]);
    assert.equal((await world.store.find(launch.run.runId))?.paymentLogged, true);
  }
});

test('solde insuffisant : départ refusé, rien débité, emplacement libéré pour un départ moins cher', async () => {
  const world = expeditionWorld({ chargePrices: true });
  world.wallet.money.set('alice', 15);
  const refused = await world.service.launch(GUILD, 'alice', 'falaise');
  assert.deepEqual(refused, { status: 'funds', category: 'falaise', price: 20, balance: 15 });
  assert.equal(world.wallet.money.get('alice'), 15);
  assert.equal(await world.service.active(GUILD, 'alice'), null);
  const [cancelled] = [...world.store.runs.values()];
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.cancelReason, 'funds');

  const sentier = await world.service.launch(GUILD, 'alice', 'sentier');
  assert.equal(sentier.status, 'started');
  assert.equal(world.wallet.money.get('alice'), 5);
});

test('clics simultanés : un seul départ, un seul débit, les autres voient l’expédition en cours', async () => {
  const world = expeditionWorld({ chargePrices: true });
  world.wallet.money.set('alice', 200);
  const launches = await Promise.all(['sentier', 'falaise', 'sommet', 'sommet', 'sentier'].map(category => world.service.launch(GUILD, 'alice', category as 'sentier')));
  const started = launches.filter(launch => launch.status === 'started');
  assert.equal(started.length, 1);
  assert.ok('run' in started[0]);
  assert.equal(world.wallet.money.get('alice'), 200 - started[0].run.price);
  assert.equal(world.wallet.burns.length, 1);
  assert.equal(world.store.runs.size, 1);
});

test('crash entre la réservation et le débit : la reprise annule sans débiter, et un débit tardif ne passe plus', async () => {
  const world = expeditionWorld({ chargePrices: true });
  world.wallet.money.set('alice', 100);
  world.wallet.debit = async () => {
    throw new Error('processus tué');
  };
  await assert.rejects(world.service.launch(GUILD, 'alice', 'sommet'));
  const [run] = [...world.store.runs.values()];
  assert.equal(run.status, 'paying');
  assert.equal((await world.service.active(GUILD, 'alice'))?.runId, run.runId, 'l’emplacement reste pris pendant la vérification');
  assert.equal(await world.service.reconcilePayments(), 0, 'rien n’est tranché pendant le délai de grâce');

  world.clock.now = run.endsAt.getTime();
  assert.equal(await world.service.settleDue(), 0, 'un départ non payé ne rentre jamais');
  assert.equal(await world.service.reconcilePayments(), 1);
  assert.equal(world.store.runs.get(run.runId)?.status, 'cancelled');
  assert.equal(world.store.runs.get(run.runId)?.cancelReason, 'abandoned');
  assert.equal(await world.service.active(GUILD, 'alice'), null);

  delete (world.wallet as { debit?: unknown }).debit;
  assert.equal(await world.wallet.debit('alice', 50, run.runId), 'voided', 'le débit en vol arrivé après l’annulation est refusé');
  assert.equal(world.wallet.money.get('alice'), 100);
  assert.deepEqual(world.wallet.burns, []);
});

test('débit passé mais acquittement perdu : la reprise confirme le départ, débité une seule fois', async () => {
  const world = expeditionWorld({ chargePrices: true });
  world.wallet.money.set('alice', 100);
  world.wallet.failNextDebitAfterWrite = true;
  await assert.rejects(world.service.launch(GUILD, 'alice', 'falaise'));
  const [run] = [...world.store.runs.values()];
  assert.equal(run.status, 'paying');
  assert.equal(world.wallet.money.get('alice'), 80);

  assert.equal((await world.service.launch(GUILD, 'alice', 'sentier')).status, 'busy', 'un nouveau clic ne débite pas une seconde fois');
  world.clock.now += EXPEDITION_PAYMENT_GRACE_MS;
  assert.equal(await world.service.reconcilePayments(), 1);
  assert.equal(world.store.runs.get(run.runId)?.status, 'active');
  assert.equal(await world.service.reconcilePayments(), 0);
  world.clock.now += EXPEDITION_PAYMENT_GRACE_MS;
  await world.service.reconcilePayments();
  assert.equal(world.wallet.money.get('alice'), 80);
  assert.deepEqual(world.wallet.burns, [{ userId: 'alice', amount: 20, runId: run.runId }], 'journal économie écrit une fois par la reprise');

  world.clock.now = run.endsAt.getTime();
  assert.equal(await world.service.settleDue(), 1, 'le départ confirmé rentre comme les autres');
});

test('journal économie en échec : le départ reste débité et actif, la reprise réécrit le journal une fois', async () => {
  const world = expeditionWorld({ chargePrices: true });
  world.wallet.money.set('alice', 100);
  const logDebit = world.wallet.logDebit.bind(world.wallet);
  world.wallet.logDebit = async () => {
    throw new Error('journal indisponible');
  };
  const launch = await world.service.launch(GUILD, 'alice', 'sentier');
  assert.equal(launch.status, 'started');
  assert.equal(world.failures.length, 1);
  assert.equal(world.wallet.money.get('alice'), 90);

  world.wallet.logDebit = logDebit;
  world.clock.now += EXPEDITION_PAYMENT_GRACE_MS;
  await world.service.reconcilePayments();
  await world.service.reconcilePayments();
  assert.equal(world.wallet.burns.length, 1);
  assert.equal(world.wallet.money.get('alice'), 90);
});
