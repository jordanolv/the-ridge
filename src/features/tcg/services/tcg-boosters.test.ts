import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTcgBoosterSlots, effectiveTcgSlot, isFreeChoiceBooster, tcgRarityRank, type TcgRarity } from '../tcg.types';
import { MemoryTcgInventory, MemoryTcgOpeningStore, MemoryTcgPurchaseStore, MemoryTcgShopWeeks, MemoryTcgWallet } from '../testing/tcg-opening-fakes';
import { MemoryTcgBoosters } from '../testing/tcg-booster-fakes';
import { MemoryTcgTransitionWorld } from '../testing/tcg-fakes';
import { TcgBoosterCatalogService } from './tcg-booster-catalog.service';
import { tcgBoosterFields, tcgConfigFields, tcgGuaranteeError } from './tcg-booster.rules';
import { availableRarity, drawBooster, type TcgRandom } from './tcg-draw';
import { addOpenedCards } from './tcg-inventory.math';
import { TCG_OPENING_EXPIRY_MS } from './tcg-opening.store';
import { shopBoosters } from './tcg-player.service';
import { STALE_OPENING_MS, TcgOpeningService } from './tcg-opening.service';
import { TcgPublicationNotSentError, TcgPublicationRefusedError, TcgPublicationService, TCG_NONCE_WINDOW_MS } from './tcg-publication.service';
import { STALE_PURCHASE_MS, TcgPurchaseService, tcgPurchaseReceipt } from './tcg-purchase.service';

const GUILD = 'g';
const BOOSTER = 'b'.repeat(24);

function seeded(seed: number) {
  let state = seed >>> 0;
  return (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
}

const POOL: { id: string; rarity: TcgRarity }[] = [
  ...Array.from({ length: 20 }, (_, index) => ({ id: `common-${index}`, rarity: 'common' as const })),
  ...Array.from({ length: 12 }, (_, index) => ({ id: `uncommon-${index}`, rarity: 'uncommon' as const })),
  ...Array.from({ length: 8 }, (_, index) => ({ id: `rare-${index}`, rarity: 'rare' as const })),
  { id: 'holo', rarity: 'holo' },
  { id: 'ultra', rarity: 'epic' },
  { id: 'illustration', rarity: 'illustration' },
  { id: 'speciale', rarity: 'legendary' },
  { id: 'secrete', rarity: 'secret' },
];

const RARE_RANK = tcgRarityRank('rare');
const RARE_ONLY = { weights: [{ rarity: 'rare' as const, weight: 1 }] };
const SPECIALE_OR_BETTER = { weights: [{ rarity: 'legendary' as const, weight: 2 }, { rarity: 'secret' as const, weight: 1 }] };
const lowest = () => 0;
const highest = (max: number) => max - 1;

test('booster par défaut : 5 cartes, aucun emplacement ne garantit une Rare ou mieux', () => {
  const slots = defaultTcgBoosterSlots();
  assert.equal(slots.length, 5);
  assert.equal(tcgGuaranteeError(slots, 'standard'), null);
  assert.equal(tcgGuaranteeError(slots, 'archive'), null);
  for (const slot of slots) assert.ok(slot.weights.some(({ rarity }) => tcgRarityRank(rarity) < RARE_RANK));
  const random = seeded(7);
  for (let round = 0; round < 500; round++) {
    const cards = drawBooster(POOL, slots, random);
    assert.equal(cards.length, 5);
    for (const card of cards.slice(0, 3)) assert.ok(card.rarity === 'common' || card.rarity === 'uncommon');
    assert.ok(cards[3].rarity === 'uncommon' || cards[3].rarity === 'rare');
  }
});

test('tirage déterministe : un booster par défaut peut s’ouvrir sans aucune Rare ni supérieure', () => {
  const cards = drawBooster(POOL, defaultTcgBoosterSlots(), lowest);
  assert.deepEqual(
    cards.map(card => card.rarity),
    ['common', 'common', 'common', 'uncommon', 'uncommon'],
  );
  assert.ok(cards.every(card => tcgRarityRank(card.rarity) < RARE_RANK));
  assert.equal(drawBooster(POOL, defaultTcgBoosterSlots(), highest)[4].rarity, 'secret');
});

test('booster exceptionnel : ses garanties sont tenues à chaque tirage', () => {
  const slots = [...defaultTcgBoosterSlots().slice(0, 3), RARE_ONLY, SPECIALE_OR_BETTER];
  assert.equal(tcgGuaranteeError(slots, 'exceptional'), null);
  for (const random of [lowest, highest, seeded(11)]) {
    for (let round = 0; round < 50; round++) {
      const cards = drawBooster(POOL, slots, random);
      assert.equal(cards[3].rarity, 'rare');
      assert.ok(tcgRarityRank(cards[4].rarity) >= tcgRarityRank('legendary'));
    }
  }
});

test('garanties refusées hors exceptionnel : une Rare seule suffit à faire une garantie', () => {
  const withRare = [...defaultTcgBoosterSlots().slice(0, 4), RARE_ONLY];
  assert.match(tcgGuaranteeError(withRare, 'standard') ?? '', /Emplacement 5 : garantir une Rare ou mieux est réservé au booster exceptionnel/);
  assert.ok(tcgGuaranteeError(withRare, 'archive'));
  const holoOrBetter = [...defaultTcgBoosterSlots().slice(0, 4), { weights: [{ rarity: 'holo' as const, weight: 9 }, { rarity: 'epic' as const, weight: 1 }] }];
  assert.ok(tcgGuaranteeError(holoOrBetter, 'standard'));
  const oneUncommonChance = [...defaultTcgBoosterSlots().slice(0, 4), { weights: [{ rarity: 'uncommon' as const, weight: 1 }, { rarity: 'rare' as const, weight: 99 }] }];
  assert.equal(tcgGuaranteeError(oneUncommonChance, 'standard'), null);
});

test('emplacement chance : chances des Holo et au-dessus inchangées, 30 % de Peu commune à la place de la Rare garantie', () => {
  const random = seeded(42);
  const counts = new Map<TcgRarity, number>();
  const rounds = 60_000;
  for (let round = 0; round < rounds; round++) {
    const chance = drawBooster(POOL, defaultTcgBoosterSlots(), random)[4];
    counts.set(chance.rarity, (counts.get(chance.rarity) ?? 0) + 1);
  }
  const rate = (rarity: TcgRarity) => (counts.get(rarity) ?? 0) / rounds;
  assert.ok(Math.abs(rate('uncommon') - 0.3) < 0.01, `peu commune ${rate('uncommon')}`);
  assert.ok(Math.abs(rate('rare') - 0.2408) < 0.01, `rare ${rate('rare')}`);
  assert.ok(Math.abs(rate('holo') - 1 / 3) < 0.01, `holo ${rate('holo')}`);
  assert.ok(Math.abs(rate('epic') - 1 / 15) < 0.006, `ultra ${rate('epic')}`);
  assert.ok(Math.abs(rate('illustration') - 1 / 25) < 0.005, `illustration ${rate('illustration')}`);
  assert.ok(Math.abs(rate('legendary') - 1 / 80) < 0.003, `spéciale ${rate('legendary')}`);
  assert.ok(Math.abs(rate('secret') - 1 / 150) < 0.002, `secrète ${rate('secret')}`);
});

test('une rareté absente du contenu retombe sur la plus proche en dessous, sinon au-dessus', () => {
  assert.equal(availableRarity('secret', new Set<TcgRarity>(['common', 'rare'])), 'rare');
  assert.equal(availableRarity('uncommon', new Set<TcgRarity>(['common', 'rare'])), 'common');
  assert.equal(availableRarity('common', new Set<TcgRarity>(['rare'])), 'rare');
  const cards = drawBooster([{ id: 'seule', rarity: 'rare' as const }], defaultTcgBoosterSlots(), seeded(1));
  assert.deepEqual(
    cards.map(card => card.id),
    ['seule', 'seule', 'seule', 'seule', 'seule'],
  );
});

test('un double augmente la quantité possédée, seule la première occurrence est nouvelle', () => {
  const at = new Date('2026-12-23T10:00:00Z');
  const { cards, isNew } = addOpenedCards([{ cardId: 'a', count: 1, firstObtainedAt: at }], ['a', 'b', 'b'], at);
  assert.deepEqual(isNew, [false, true, false]);
  assert.deepEqual(
    cards.map(card => [card.cardId, card.count]),
    [
      ['a', 2],
      ['b', 2],
    ],
  );
});

test('règles des boosters : slots par défaut, poids validés, prix optionnel', () => {
  const created = tcgBoosterFields({ name: 'Origines', setIds: ['a'.repeat(24)] });
  assert.ok(created.ok && created.value.slots.length === 5 && created.value.price === null && created.value.status === 'draft');
  assert.equal(tcgBoosterFields({ name: 'X', slots: [] }).ok, false);
  assert.equal(tcgBoosterFields({ name: 'X', slots: [{ weights: [{ rarity: 'rare', weight: 0 }] }] }).ok, false);
  assert.equal(tcgBoosterFields({ name: 'X', slots: [{ weights: [{ rarity: 'mythique', weight: 1 }] }] }).ok, false);
  assert.equal(tcgBoosterFields({ name: 'X', setIds: ['pas-un-id'] }).ok, false);
  assert.equal(tcgBoosterFields({ name: 'X', inconnu: 1 }).ok, false);
  assert.equal(tcgBoosterFields({ name: 'X', slots: defaultTcgBoosterSlots().slice(0, 4) }).ok, false, 'un booster contient 5 cartes');
  const guaranteed = [...defaultTcgBoosterSlots().slice(0, 4), SPECIALE_OR_BETTER];
  const exceptional = tcgBoosterFields({ name: 'Gala', kind: 'exceptional', price: 60, slots: guaranteed });
  assert.ok(exceptional.ok && exceptional.value.kind === 'exceptional' && exceptional.value.price === 60);
  const limit = tcgConfigFields({ shopWeeklyLimit: 5 });
  assert.ok(limit.ok && limit.value.shopWeeklyLimit === 5);
  const off = tcgConfigFields({ shopWeeklyLimit: null });
  assert.ok(off.ok && off.value.shopWeeklyLimit === null);
  assert.equal(tcgConfigFields({ shopWeeklyLimit: 0 }).ok, false);
});

function openingWorld({ enabled = true, freeChoice = true, random = seeded(3) as TcgRandom } = {}) {
  let now = Date.parse('2026-12-23T12:00:00Z');
  let ids = 0;
  const store = new MemoryTcgOpeningStore();
  const inventory = new MemoryTcgInventory();
  const state = { enabled };
  const service = new TcgOpeningService({
    store,
    inventory,
    isEnabled: async () => state.enabled,
    openableBooster: async (_guildId, boosterId) => (boosterId === BOOSTER ? { id: BOOSTER, freeChoice, slots: defaultTcgBoosterSlots(), pool: POOL } : null),
    random,
    now: () => now,
    newOpeningId: () => `ouverture-${++ids}`,
  });
  return { service, store, inventory, state, advance: (ms: number) => (now += ms) };
}

const openRequest = (requestId: string, source: 'stock' | 'transition' = 'stock') => ({ guildId: GUILD, userId: 'alice', boosterId: BOOSTER, source, requestId });

test('ouverture : débit du booster et cartes en une fois, un rejeu rend les mêmes cartes sans second débit', async () => {
  const w = openingWorld();
  w.inventory.give('alice', BOOSTER, 1);
  const first = await w.service.open(openRequest('requete-1'));
  assert.equal(first.status, 'opened');
  const replay = await w.service.open(openRequest('requete-1'));
  assert.equal(replay.status, 'opened');
  if (first.status !== 'opened' || replay.status !== 'opened') return;
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.opening.cards, first.opening.cards);
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 0);
  assert.equal(w.inventory.commits, 1);
  assert.equal((await w.service.open(openRequest('requete-2'))).status, 'refused');
});

test('ouverture déterministe d’un booster par défaut sans aucune Rare ni supérieure', async () => {
  const w = openingWorld({ random: lowest });
  w.inventory.give('alice', BOOSTER, 1);
  const opened = await w.service.open(openRequest('sans-rare-1'));
  assert.equal(opened.status, 'opened');
  if (opened.status !== 'opened') return;
  assert.equal(opened.opening.cards.length, 5);
  assert.ok(opened.opening.cards.every(card => tcgRarityRank(card.rarity) < RARE_RANK));
});

test('configurations existantes : un booster publié avec une Rare garantie se retire encore, mais ne repasse pas en vente sous un autre type', async () => {
  const world = new MemoryTcgTransitionWorld();
  await world.seedPlayableSet(GUILD);
  const [set] = world.catalog.sets;
  const store = new MemoryTcgBoosters(world.catalog);
  const service = new TcgBoosterCatalogService(store);
  const legacySlots = [...defaultTcgBoosterSlots().slice(0, 3), RARE_ONLY, defaultTcgBoosterSlots()[4]];
  const legacyFields = {
    name: 'Première ascension',
    description: '',
    icon: '',
    accentColor: '#F5C451',
    kind: 'standard' as const,
    status: 'active' as const,
    featured: false,
    setIds: [set.id],
    price: 25,
    sortOrder: 0,
    slots: legacySlots,
  };
  const legacy = await store.create(GUILD, legacyFields);
  assert.match(tcgGuaranteeError(legacy.slots, legacy.kind) ?? '', /Emplacement 4/);

  const renamed = await service.update(GUILD, legacy.id, { name: 'Première ascension (ancienne)' });
  assert.ok(renamed.ok);
  const retired = await service.update(GUILD, legacy.id, { status: 'retired' });
  assert.ok(retired.ok && retired.data.status === 'retired');
  const archived = await service.update(GUILD, legacy.id, { kind: 'archive' });
  assert.match(archived.ok ? '' : archived.error, /Emplacement 4 : garantir une Rare ou mieux/);

  const draft = await store.create(GUILD, { ...legacyFields, name: 'Brouillon', status: 'draft' });
  const published = await service.update(GUILD, draft.id, { status: 'active' });
  assert.equal(published.ok === false && published.status, 400);
  const fixed = await service.update(GUILD, draft.id, { status: 'active', slots: defaultTcgBoosterSlots() });
  assert.ok(fixed.ok && fixed.data.status === 'active');

  const standardWithRare = await service.create(GUILD, { name: 'Gala', kind: 'standard', slots: legacySlots });
  assert.match(standardWithRare.ok ? '' : standardWithRare.error, /réservé au booster exceptionnel/);
  assert.ok((await service.create(GUILD, { name: 'Gala', kind: 'exceptional', slots: legacySlots })).ok);
  assert.ok((await service.create(GUILD, { name: 'Origines' })).ok);
});

test('ouverture : deux clics simultanés sur la même demande ne dépensent qu’un booster', async () => {
  const w = openingWorld();
  w.inventory.give('alice', BOOSTER, 3);
  const results = await Promise.all([w.service.open(openRequest('double-clic')), w.service.open(openRequest('double-clic'))]);
  assert.ok(results.every(result => result.status === 'opened'));
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 2);
  assert.equal(w.store.records.size, 1);
});

test('ouverture : le booster de transition se dépense à part, une clé réutilisée pour un autre booster est refusée', async () => {
  const w = openingWorld();
  w.inventory.member('alice').transitionBoosters = 1;
  assert.equal((await w.service.open(openRequest('transition-1', 'transition'))).status, 'opened');
  assert.equal(w.inventory.member('alice').transitionBoosters, 0);
  const conflict = await w.service.open({ ...openRequest('transition-1'), boosterId: 'c'.repeat(24) });
  assert.deepEqual(conflict, { status: 'refused', reason: 'conflict' });
});

test('ouverture : un booster offert ne s’ouvre que dans un booster standard en vente', async () => {
  const w = openingWorld({ freeChoice: false });
  w.inventory.member('alice').transitionBoosters = 1;
  assert.deepEqual(await w.service.open(openRequest('gala', 'transition')), { status: 'refused', reason: 'booster' });
  assert.equal(w.inventory.member('alice').transitionBoosters, 1);
});

test('chances affichées : une rareté absente des séries est reportée sur celle qui sera vraiment tirée', () => {
  const chance = defaultTcgBoosterSlots()[4];
  const withoutSecret = effectiveTcgSlot(chance, ['common', 'uncommon', 'rare', 'holo', 'epic', 'illustration', 'legendary']);
  assert.equal(withoutSecret.weights.find(entry => entry.rarity === 'secret'), undefined);
  assert.equal(withoutSecret.weights.find(entry => entry.rarity === 'legendary')?.weight, 125 + 67);
});

test('ouverture : refusée tant que le TCG n’est pas activé', async () => {
  const w = openingWorld({ enabled: false });
  w.inventory.give('alice', BOOSTER, 1);
  assert.deepEqual(await w.service.open(openRequest('avant-bascule')), { status: 'refused', reason: 'disabled' });
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 1);
});

test('ouverture : une réservation restée en reprise au-delà de l’expiration est refusée sans écriture', async () => {
  const w = openingWorld();
  w.inventory.give('alice', BOOSTER, 1);
  w.inventory.failNextCommit = true;
  await assert.rejects(w.service.open(openRequest('oubliee')));
  w.advance(TCG_OPENING_EXPIRY_MS + 1);
  await w.service.recoverStale();
  assert.equal([...w.store.records.values()][0].state, 'refused');
  assert.deepEqual(await w.service.open(openRequest('oubliee')), { status: 'refused', reason: 'expired' });
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 1);
});

test('boosters du joueur : un booster possédé reste visible sans carte à tirer, ni vendu ni ouvrable', () => {
  const booster = {
    id: BOOSTER,
    name: 'Première ascension',
    description: '',
    icon: '',
    accentColor: '#F5C451',
    kind: 'standard' as const,
    status: 'active' as const,
    featured: false,
    setIds: [],
    price: 25,
    sortOrder: 0,
    slots: defaultTcgBoosterSlots(),
    poolSize: 0,
    poolRarities: [],
    createdAt: '',
    updatedAt: '',
  };
  const empty = { boosters: [], transitionBoosters: 0, fragments: 0, cards: [] };
  assert.deepEqual(shopBoosters([booster], [], empty), []);
  const [owned] = shopBoosters([booster], [], { ...empty, boosters: [{ boosterId: BOOSTER, count: 2 }] });
  assert.equal(owned.owned, 2);
  assert.equal(owned.forSale, false);
  assert.equal(owned.openable, false);
});

test('booster au choix : seulement un standard en vente, jamais un exceptionnel, un booster hors boutique ou retiré', () => {
  const booster = { kind: 'standard' as const, status: 'active' as const, price: 25 };
  assert.equal(isFreeChoiceBooster(booster), true);
  assert.equal(isFreeChoiceBooster({ ...booster, price: null }), false);
  assert.equal(isFreeChoiceBooster({ ...booster, kind: 'exceptional' }), false);
  assert.equal(isFreeChoiceBooster({ ...booster, kind: 'archive' }), false);
  assert.equal(isFreeChoiceBooster({ ...booster, status: 'retired' }), false);
});

test('ouverture : une panne après la réservation est terminée par la reprise, avec les cartes tirées au départ', async () => {
  const w = openingWorld();
  w.inventory.give('alice', BOOSTER, 1);
  w.inventory.failNextCommit = true;
  await assert.rejects(w.service.open(openRequest('panne')));
  const reserved = [...w.store.records.values()][0];
  assert.equal(reserved.state, 'opening');
  assert.equal(await w.service.recoverStale(), 0);
  w.advance(STALE_OPENING_MS + 1);
  assert.equal(await w.service.recoverStale(), 1);
  const recovered = w.store.records.get(reserved.openingId)!;
  assert.equal(recovered.state, 'opened');
  assert.deepEqual(
    recovered.cards.map(card => card.cardId),
    reserved.cards.map(card => card.cardId),
  );
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 0);
  const replay = await w.service.open(openRequest('panne'));
  assert.ok(replay.status === 'opened' && replay.replayed);
  assert.equal(w.inventory.commits, 1);
});

function purchaseWorld({ limit = null as number | null, balance = 100 } = {}) {
  let now = Date.parse('2026-12-23T12:00:00Z');
  let ids = 0;
  const store = new MemoryTcgPurchaseStore();
  const wallet = new MemoryTcgWallet();
  const weeks = new MemoryTcgShopWeeks();
  const inventory = new MemoryTcgInventory();
  wallet.balances.set('alice', balance);
  const grants = { fail: false };
  const service = new TcgPurchaseService({
    store,
    isEnabled: async () => true,
    shopOpen: async () => true,
    purchasableBooster: async (_guildId, boosterId) => (boosterId === BOOSTER ? { id: BOOSTER, name: 'Origines', price: 25 } : null),
    weeklyLimit: async () => limit,
    reserveWeekly: (purchase, receipt) => weeks.reserve(purchase, receipt),
    releaseWeekly: (purchase, receipt) => weeks.release(purchase, receipt),
    debitOnce: (userId, amount, receipt) => wallet.debitOnce(userId, amount, receipt),
    grantOnce: async (purchase, receipt) => {
      if (grants.fail) throw new Error('panne Mongo simulée');
      await inventory.grantOnce(purchase.userId, purchase.boosterId, purchase.quantity, receipt);
    },
    logBurnOnce: (userId, amount, reason, receipt) => wallet.logBurnOnce(userId, amount, reason, receipt),
    weekKey: () => '2026-W52',
    now: () => now,
    sleep: async ms => {
      now += ms;
    },
    newPurchaseId: () => `achat-${++ids}`,
  });
  return { service, store, wallet, weeks, inventory, grants, advance: (ms: number) => (now += ms) };
}

const buyRequest = (requestId: string, quantity = 1) => ({ guildId: GUILD, userId: 'alice', boosterId: BOOSTER, quantity, requestId });


test('achat : un bail perdu en route arrête l’exécution avant le journal, la reprise termine une seule fois', async () => {
  const w = purchaseWorld();
  const renew = w.store.renew.bind(w.store);
  let renewals = 0;
  w.store.renew = async (purchaseId, leaseUntil, next) => (++renewals === 2 ? false : renew(purchaseId, leaseUntil, next));
  const first = await w.service.buy({ guildId: GUILD, userId: 'alice', boosterId: BOOSTER, quantity: 1, requestId: 'bail-perdu' });
  assert.deepEqual(first, { ok: false, reason: 'busy' });
  assert.equal(w.wallet.burns.size, 0);
  w.store.renew = renew;
  w.advance(STALE_PURCHASE_MS + 60_000);
  assert.equal(await w.service.recoverStale(), 1);
  assert.equal(w.wallet.balances.get('alice'), 75);
  assert.equal(w.wallet.burns.size, 1);
});
test('achat : débit, boosters et burn une seule fois, même rejoué', async () => {
  const w = purchaseWorld();
  const first = await w.service.buy(buyRequest('achat-cle', 2));
  assert.ok(first.ok);
  const replay = await w.service.buy(buyRequest('achat-cle', 2));
  assert.ok(replay.ok && replay.replayed);
  assert.equal(w.wallet.balances.get('alice'), 50);
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 2);
  assert.deepEqual([...w.wallet.burns.values()], [50]);
  assert.deepEqual(await w.service.buy(buyRequest('achat-cle', 3)), { ok: false, reason: 'conflict' });
});

test('achat : deux clics simultanés sur la même demande ne débitent qu’une fois', async () => {
  const w = purchaseWorld();
  const results = await Promise.all([w.service.buy(buyRequest('simultane')), w.service.buy(buyRequest('simultane'))]);
  assert.ok(results.every(result => result.ok));
  assert.equal(w.wallet.balances.get('alice'), 75);
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 1);
});

test('achat : solde insuffisant = refus sans booster ni burn, et la limite hebdomadaire est rendue', async () => {
  const w = purchaseWorld({ balance: 20, limit: 3 });
  assert.deepEqual(await w.service.buy(buyRequest('trop-cher')), { ok: false, reason: 'funds' });
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER) ?? 0, 0);
  assert.equal(w.wallet.burns.size, 0);
  assert.equal(w.weeks.bought.get('alice:2026-W52'), 0);
});

test('achat : la limite hebdomadaire, quand elle est réglée, bloque au-delà', async () => {
  const w = purchaseWorld({ balance: 1000, limit: 3 });
  assert.ok((await w.service.buy(buyRequest('lot-1', 2))).ok);
  assert.deepEqual(await w.service.buy(buyRequest('lot-2', 2)), { ok: false, reason: 'limit' });
  assert.ok((await w.service.buy(buyRequest('lot-3', 1))).ok);
  assert.equal(w.wallet.balances.get('alice'), 925);
});

test('achat : sans limite réglée, aucun plafond', async () => {
  const w = purchaseWorld({ balance: 1000 });
  for (let index = 0; index < 4; index++) assert.ok((await w.service.buy(buyRequest(`sans-limite-${index}`, 10))).ok);
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 40);
});

test('achat : une panne après le débit est terminée par la reprise, sans second débit', async () => {
  const w = purchaseWorld();
  w.grants.fail = true;
  assert.deepEqual(await w.service.buy(buyRequest('panne-achat')), { ok: false, reason: 'busy' });
  assert.equal(w.wallet.balances.get('alice'), 75);
  w.grants.fail = false;
  w.advance(STALE_PURCHASE_MS + 60_000);
  assert.equal(await w.service.recoverStale(), 1);
  assert.equal(w.wallet.balances.get('alice'), 75);
  assert.equal(w.inventory.member('alice').boosters.get(BOOSTER), 1);
  const purchase = await w.store.find(GUILD, 'alice', 'panne-achat');
  assert.equal(purchase?.state, 'completed');
  assert.equal(w.wallet.burns.get(tcgPurchaseReceipt(purchase!)), 25);
});

function publicationWorld() {
  let now = Date.parse('2026-12-23T12:00:00Z');
  const store = new MemoryTcgOpeningStore();
  const sent: string[] = [];
  const reports: string[] = [];
  const gateway = { fail: null as Error | null };
  const channel = { id: 'salon-activite' as string | null };
  const service = new TcgPublicationService({
    store,
    gateway: {
      async send(channelId, opening) {
        if (gateway.fail) throw gateway.fail;
        sent.push(`${channelId}:${opening.openingId}`);
        return `message-${sent.length}`;
      },
    },
    channelId: async () => channel.id,
    report: async (opening, outcome) => {
      reports.push(`${opening.openingId}:${outcome.status}`);
    },
    now: () => now,
  });
  store.records.set('o1', {
    openingId: 'o1',
    guildId: GUILD,
    userId: 'alice',
    requestId: 'r1',
    boosterId: BOOSTER,
    source: 'stock',
    state: 'opened',
    refusal: null,
    cards: [],
    createdAt: new Date(now),
    publishStatus: 'pending',
    publishDeadlineAt: new Date(now + 30_000),
    revealedAt: null,
    publishAttempts: 0,
    publishLeaseUntil: null,
    firstPublishAttemptAt: null,
    nextAttemptAt: null,
    publishChannelId: null,
    publishedMessageId: null,
    publishError: null,
  });
  return { service, store, sent, reports, gateway, channel, advance: (ms: number) => (now += ms) };
}

test('publication : rien avant la révélation ou l’échéance, puis un seul message même si révélé deux fois', async () => {
  const w = publicationWorld();
  assert.equal(await w.service.publishDue(), 0);
  await Promise.all([w.service.reveal('o1'), w.service.reveal('o1')]);
  await w.service.publishDue();
  assert.deepEqual(w.sent, ['salon-activite:o1']);
  assert.equal(w.store.records.get('o1')?.publishStatus, 'published');
});

test('publication : sans signal de l’écran, le serveur publie seul après l’échéance', async () => {
  const w = publicationWorld();
  w.advance(31_000);
  assert.equal(await w.service.publishDue(), 1);
  assert.deepEqual(w.sent, ['salon-activite:o1']);
});

test('publication : erreur passagère réessayée dans la fenêtre du nonce, puis abandon sans renvoi à l’aveugle', async () => {
  const w = publicationWorld();
  w.gateway.fail = new Error('réseau coupé');
  await w.service.reveal('o1');
  assert.equal(w.store.records.get('o1')?.publishStatus, 'pending');
  w.advance(TCG_NONCE_WINDOW_MS + 1);
  w.gateway.fail = null;
  await w.service.publishDue();
  assert.deepEqual(w.sent, []);
  assert.equal(w.store.records.get('o1')?.publishStatus, 'failed');
  assert.deepEqual(w.reports, ['o1:failed']);
});

test('publication : un échec avant l’envoi n’ouvre pas la fenêtre du nonce, la publication repart ensuite', async () => {
  const w = publicationWorld();
  w.gateway.fail = new TcgPublicationNotSentError('Mongo indisponible');
  await w.service.reveal('o1');
  w.advance(TCG_NONCE_WINDOW_MS + 60_000);
  w.gateway.fail = null;
  await w.service.publishDue();
  assert.equal(w.sent.length, 1);
  assert.equal(w.store.records.get('o1')?.publishStatus, 'published');
});

test('publication : salon refusé = échec journalisé ; aucun salon = ignorée', async () => {
  const refused = publicationWorld();
  refused.gateway.fail = new TcgPublicationRefusedError('Permissions manquantes');
  await refused.service.reveal('o1');
  assert.equal(refused.store.records.get('o1')?.publishStatus, 'failed');
  assert.deepEqual(refused.reports, ['o1:failed']);

  const none = publicationWorld();
  none.channel.id = null;
  await none.service.reveal('o1');
  assert.equal(none.store.records.get('o1')?.publishStatus, 'skipped');
  assert.deepEqual(none.sent, []);
});
