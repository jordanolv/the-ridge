import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryTcgTransitionWorld, phMember, SHOP_RATES, TCG_GUILD } from '../testing/tcg-fakes';
import { conversionMoney } from './tcg-transition.rates';
import { TcgTransitionService, tcgTransitionReceipt } from './tcg-transition.service';

const RECEIPT = tcgTransitionReceipt(TCG_GUILD);

function world() {
  const w = new MemoryTcgTransitionWorld();
  w.addMember(phMember('alice', { packs: { sentier: 2, falaise: 1, sommet: 1 }, tickets: { sentier: 3, falaise: 1, sommet: 2 }, fragments: 47, mountains: ['Everest', 'Mont_Blanc'] }));
  w.addMember(phMember('bob', { packs: { sentier: 1, falaise: 0, sommet: 0 }, fragments: 3 }));
  w.addMember(phMember('carla', { mountains: ['Aneto'] }));
  w.addMember(phMember('dan'));
  return w;
}

test('barème calé sur la boutique : pack au prix, expédition = dernière carte du pack, fragments au prorata', () => {
  assert.deepEqual(SHOP_RATES.packs, { sentier: 15, falaise: 25, sommet: 45 });
  assert.deepEqual(SHOP_RATES.tickets, { sentier: 5, falaise: 5, sommet: 25 });
  assert.equal(SHOP_RATES.cardValue, 5);
  assert.equal(conversionMoney({ packs: { sentier: 2, falaise: 1, sommet: 1 }, tickets: { sentier: 3, falaise: 1, sommet: 2 }, fragments: 47 }, SHOP_RATES), 30 + 25 + 45 + 15 + 5 + 50 + 11);
  assert.equal(conversionMoney({ packs: { sentier: 0, falaise: 0, sommet: 0 }, tickets: { sentier: 0, falaise: 0, sommet: 0 }, fragments: 3 }, SHOP_RATES), 0);
});

test('aperçu en lecture seule : détail par palier, total, boosters de transition et prérequis', async () => {
  const w = world();
  const preview = await w.service().preview(TCG_GUILD);
  assert.equal(preview.membersWithStock, 2);
  assert.deepEqual(preview.packs.sentier, { count: 3, money: 45 });
  assert.deepEqual(preview.tickets.sommet, { count: 2, money: 50 });
  assert.deepEqual(preview.fragments, { count: 50, money: 11 });
  assert.equal(preview.totalMoney, 181 + 15);
  assert.equal(preview.transitionBoosters, 2);
  assert.deepEqual(preview.prerequisites, { activeSets: 0, playableCards: 0, freeChoiceBoosters: 0, ready: false });
  assert.equal(w.members.get('alice')!.packs.sentier, 2);
  assert.equal(w.balances.size, 0);
});

test('refusée sans série active avec au moins une carte : rien n’est converti', async () => {
  const w = world();
  await w.catalog.createSet(TCG_GUILD, { code: 'TRG', name: 'Vide', description: '', icon: '', accentColor: '#F5C451', boosterPrice: null, status: 'active', sortOrder: 0 });
  const result = await w.service().activate(TCG_GUILD);
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.status, 409);
  assert.equal(w.members.get('alice')!.packs.sentier, 2);
  assert.equal(w.balances.size, 0);
  assert.equal((await w.catalog.config(TCG_GUILD)).enabled, false);
  assert.equal(w.catalog.started.has(TCG_GUILD), false);
});

test('refusée sans booster standard en vente : les boosters au choix ne pourraient pas s’ouvrir, rien n’est converti', async () => {
  const w = world();
  await w.seedPlayableSet();
  w.freeChoiceBoosters = 0;
  const preview = await w.service().preview(TCG_GUILD);
  assert.deepEqual(preview.prerequisites, { activeSets: 1, playableCards: 1, freeChoiceBoosters: 0, ready: false });
  const result = await w.service().activate(TCG_GUILD);
  assert.equal(result.ok === false && result.status, 409);
  assert.match(result.ok === false ? result.error : '', /booster standard en vente/);
  assert.equal(w.members.get('alice')!.packs.sentier, 2);
  assert.equal(w.boosters.size, 0);
  assert.equal(w.catalog.started.has(TCG_GUILD), false);
});

test('bascule : stocks convertis en monnaie puis remis à zéro, montagnes intactes, booster pour ≥ 1 montagne, TCG activé', async () => {
  const w = world();
  await w.seedPlayableSet();
  const result = await w.service().activate(TCG_GUILD);
  assert.ok(result.ok);
  assert.deepEqual(result.data, { enabled: true, processed: 3, moneyMinted: 196, boostersCredited: 2, failures: [] });

  assert.equal(w.balances.get('alice'), 181);
  assert.equal(w.balances.get('bob'), 15);
  assert.equal(w.balances.has('carla'), false);
  assert.deepEqual(w.economyLogs.map(log => log.receipt), [RECEIPT, RECEIPT]);

  const alice = w.members.get('alice')!;
  assert.deepEqual(alice.packs, { sentier: 0, falaise: 0, sommet: 0 });
  assert.deepEqual(alice.tickets, { sentier: 0, falaise: 0, sommet: 0 });
  assert.equal(alice.fragments, 0);
  assert.deepEqual(alice.mountains, ['Everest', 'Mont_Blanc']);
  assert.deepEqual(w.members.get('carla')!.mountains, ['Aneto']);

  assert.equal(w.boosters.get('alice'), 1);
  assert.equal(w.boosters.get('carla'), 1);
  assert.equal(w.boosters.has('bob'), false);

  const config = await w.catalog.config(TCG_GUILD);
  assert.equal(config.enabled, true);
  assert.equal(config.transitionDoneAt, '2026-12-21T12:00:00.000Z');
});

test('Peak Hunters est coupé avant la première conversion : aucun crédit ne peut arriver dans un stock déjà converti', async () => {
  const w = world();
  await w.seedPlayableSet();
  const steps: string[] = [];
  const deps = w.deps();
  const service = new TcgTransitionService({
    ...deps,
    config: { ...deps.config, markStarted: async (guildId, at) => (steps.push('started'), deps.config.markStarted(guildId, at)) },
    waitForPeakHuntersCutoff: async () => void steps.push('cutoff'),
    stocks: { ...deps.stocks, convertOnce: async (userId, receipt) => (steps.push(`convert:${userId}`), deps.stocks.convertOnce(userId, receipt)) },
  });
  assert.ok((await service.activate(TCG_GUILD)).ok);
  assert.deepEqual(steps.slice(0, 3), ['started', 'cutoff', 'convert:alice']);
  assert.ok(w.catalog.started.has(TCG_GUILD));
});

test('double appel : aucun double crédit de monnaie ni de booster', async () => {
  const w = world();
  await w.seedPlayableSet();
  const service = w.service();
  const [first, second] = await Promise.all([service.activate(TCG_GUILD), service.activate(TCG_GUILD)]);
  assert.ok(first.ok);
  assert.equal(second.ok === false && second.status, 409);

  w.members.get('alice')!.packs.sentier = 4;
  const replay = await service.activate(TCG_GUILD);
  assert.ok(replay.ok);
  assert.equal(w.balances.get('alice'), 181);
  assert.equal(w.balances.get('bob'), 15);
  assert.equal(w.boosters.get('alice'), 1);
  assert.equal(w.economyLogs.length, 2);
  assert.equal(w.members.get('alice')!.packs.sentier, 4);
});

test('reprise après interruption : le membre en échec est repris sans re-tirer les stocks, le TCG ne s’active qu’à la fin', async () => {
  const w = world();
  await w.seedPlayableSet();
  w.failMintFor.add('alice');

  const interrupted = await w.service().activate(TCG_GUILD);
  assert.ok(interrupted.ok);
  assert.equal(interrupted.data.enabled, false);
  assert.deepEqual(interrupted.data.failures.map(failure => failure.userId), ['alice']);
  assert.equal(w.members.get('alice')!.packs.sentier, 0);
  assert.equal(w.balances.has('alice'), false);
  assert.equal((await w.catalog.config(TCG_GUILD)).enabled, false);

  w.members.get('alice')!.packs.sommet = 9;
  const pending = await w.service().preview(TCG_GUILD);
  assert.equal(pending.totalMoney, 196);
  assert.deepEqual(pending.packs.sommet, { count: 1, money: 45 });

  w.failMintFor.clear();
  const resumed = await w.service().activate(TCG_GUILD);
  assert.ok(resumed.ok);
  assert.equal(resumed.data.enabled, true);
  assert.equal(w.balances.get('alice'), 181);
  assert.equal(w.balances.get('bob'), 15);
  assert.equal(w.boosters.get('alice'), 1);
  assert.equal(w.boosters.get('carla'), 1);
  assert.equal(w.economyLogs.length, 2);
  assert.equal((await w.catalog.config(TCG_GUILD)).enabled, true);
});
