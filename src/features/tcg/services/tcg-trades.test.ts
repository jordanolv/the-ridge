import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TCG_DEFAULT_DUPLICATE_FRAGMENTS, TCG_TRADE_TTL_MS, type TcgConfigView, type TcgRarity, type TcgTradeGuard } from '../tcg.types';
import { MemoryTcgInventory } from '../testing/tcg-opening-fakes';
import { MemoryTcgTradeQuota, MemoryTcgTradeStore } from '../testing/tcg-trade-fakes';
import { exchangeCards } from './tcg-inventory.math';
import { checkTradeCards, reservedExcept, tradeGuard, type TcgMemberAges, type TcgTradeCard } from './tcg-trade.rules';
import { TcgTradeService, type TcgTradeEvent } from './tcg-trade.service';

const GUILD = 'g';
const ADA = 'ada';
const BOB = 'bob';
const CLAIRE = 'claire';
const DAN = 'dan';
const DAY = 86_400_000;
const START = Date.parse('2026-12-23T12:00:00Z');

const CARDS: Record<string, { rarity: TcgRarity; published?: boolean }> = {
  c1: { rarity: 'common' },
  c2: { rarity: 'common' },
  u1: { rarity: 'uncommon' },
  r1: { rarity: 'rare' },
  r2: { rarity: 'rare' },
  s1: { rarity: 'secret' },
  d1: { rarity: 'common', published: false },
};

const config = (patch: Partial<TcgConfigView> = {}): TcgConfigView => ({
  enabled: true,
  transitionDoneAt: '2026-12-21T00:00:00.000Z',
  boosterPrice: 25,
  cardsPerBooster: 5,
  weeklyTradeLimit: 0,
  fragmentsPerBooster: 20,
  shopWeeklyLimit: null,
  weeklyFreeBoosters: 1,
  voiceFragmentsPerHour: 4,
  gameBoosterChance: 10,
  duplicateFragments: { ...TCG_DEFAULT_DUPLICATE_FRAGMENTS },
  tradeRarityTolerance: 0,
  tradeMinServerDays: 14,
  tradeMinAccountDays: 30,
  overlays: [],
  ...patch,
});

const veteran: TcgMemberAges = { joinedAt: new Date(START - 400 * DAY), createdAt: new Date(START - 900 * DAY) };

function tradeWorld(patch: Partial<TcgConfigView> = {}) {
  const store = new MemoryTcgTradeStore();
  const quota = new MemoryTcgTradeQuota();
  const inventory = new MemoryTcgInventory();
  const events: [TcgTradeEvent, string][] = [];
  const blocked: TcgTradeGuard[] = [];
  const ages = new Map<string, TcgMemberAges | null>([
    [ADA, veteran],
    [BOB, veteran],
    [CLAIRE, veteran],
    [DAN, veteran],
  ]);
  const state = { now: START, config: config(patch), ids: 0 };
  const service = new TcgTradeService({
    store,
    quota,
    inventory,
    config: async () => state.config,
    cards: async (_guildId, ids) =>
      new Map(ids.filter(id => CARDS[id]).map(id => [id, { id, rarity: CARDS[id].rarity, published: CARDS[id].published ?? true } satisfies TcgTradeCard])),
    memberAges: async userId => ages.get(userId) ?? null,
    notify: async (event, trade) => void events.push([event, trade.tradeId]),
    blocked: async (_trade, guard) => void blocked.push(guard),
    weekKey: date => `W${Math.floor((date.getTime() - START) / (7 * DAY))}`,
    newId: () => String(++state.ids).padStart(24, '0'),
    now: () => state.now,
  });
  const give = (userId: string, ...cardIds: string[]) => {
    const member = inventory.member(userId);
    member.cards = exchangeCards(member.cards, [], cardIds, new Date(START))!;
  };
  const cards = (userId: string) => Object.fromEntries(inventory.member(userId).cards.map(card => [card.cardId, card.count]));
  let requests = 0;
  const offer = (offered: string[], requested: string[], from = ADA, to = BOB, requestId = `req-${++requests}`) =>
    service.propose({ guildId: GUILD, fromUserId: from, toUserId: to, requestId, offered, requested });
  return { service, store, quota, inventory, events, blocked, ages, state, give, cards, offer };
}

test('équivalence : même rareté carte pour carte, tolérance réglable, Secrète Or et séries non publiées exclues', () => {
  const cards = new Map(Object.entries(CARDS).map(([id, card]) => [id, { id, rarity: card.rarity, published: card.published ?? true }]));
  assert.equal(checkTradeCards(['c1'], ['c2'], cards, 0), null);
  assert.equal(checkTradeCards(['c1', 'r1'], ['r2', 'c2'], cards, 0), null);
  assert.equal(checkTradeCards(['c1'], ['r1'], cards, 0), 'unequal');
  assert.equal(checkTradeCards(['c1'], ['u1'], cards, 0), 'unequal');
  assert.equal(checkTradeCards(['c1'], ['u1'], cards, 1), null);
  assert.equal(checkTradeCards(['c1'], ['r1'], cards, 1), 'unequal');
  assert.equal(checkTradeCards(['s1'], ['s1'], cards, 2), 'untradeable');
  assert.equal(checkTradeCards(['c1'], ['d1'], cards, 0), 'cards');
  assert.equal(checkTradeCards(['c1', 'c2'], ['c1'], cards, 0), 'cards');
  assert.equal(checkTradeCards([], [], cards, 0), 'cards');
  assert.equal(checkTradeCards(['c1', 'c1', 'c1', 'c1'], ['c2', 'c2', 'c2', 'c2'], cards, 0), 'cards');
  assert.equal(checkTradeCards(['inconnue'], ['c1'], cards, 0), 'cards');
});

test('garde-fous anti double compte : ancienneté sur le serveur et âge du compte, des deux côtés', () => {
  const rules = { tradeMinServerDays: 14, tradeMinAccountDays: 30 };
  const fresh = (joinedDays: number, accountDays: number): TcgMemberAges => ({ joinedAt: new Date(START - joinedDays * DAY), createdAt: new Date(START - accountDays * DAY) });
  assert.equal(tradeGuard(veteran, veteran, rules, START), null);
  assert.equal(tradeGuard(null, veteran, rules, START), 'proposer-not-member');
  assert.equal(tradeGuard(veteran, null, rules, START), 'target-not-member');
  assert.equal(tradeGuard(fresh(3, 400), veteran, rules, START), 'proposer-new-member');
  assert.equal(tradeGuard(veteran, fresh(13, 400), rules, START), 'target-new-member');
  assert.equal(tradeGuard(fresh(20, 10), veteran, rules, START), 'proposer-new-account');
  assert.equal(tradeGuard(veteran, fresh(20, 29), rules, START), 'target-new-account');
  assert.equal(tradeGuard(fresh(0, 0), fresh(0, 0), { tradeMinServerDays: 0, tradeMinAccountDays: 0 }, START), null);
});

test('proposer réserve les cartes offertes, un renvoi retrouve la même offre', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const first = await w.offer(['c1'], ['c2'], ADA, BOB, 'req-a');
  assert.ok(first.ok && !first.replayed && first.trade.status === 'pending');
  assert.equal(first.trade.expiresAt.getTime(), START + TCG_TRADE_TTL_MS);
  assert.deepEqual(w.events, [['offer', first.trade.tradeId]]);
  assert.deepEqual([...(await w.service.reserved(GUILD, ADA))], [['c1', 1]]);

  const again = await w.offer(['c1'], ['c2'], ADA, BOB, 'req-a');
  assert.ok(again.ok && again.replayed && again.trade.tradeId === first.trade.tradeId);
  assert.deepEqual(await w.offer(['c1'], ['c2']), { ok: false, reason: 'missing' }, 'la seule copie est déjà réservée');
  assert.equal(w.store.trades.size, 1);
});

test('refus avant toute écriture : TCG coupé, soi-même, cartes absentes, trop d’offres', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1', 'c1', 'c1', 'c1', 'c1', 'c1');
  w.give(BOB, 'c2');
  assert.deepEqual(await w.offer(['c1'], ['c2'], ADA, ADA), { ok: false, reason: 'self' });
  assert.deepEqual(await w.offer(['r1'], ['r2']), { ok: false, reason: 'missing' });
  assert.deepEqual(await w.offer(['c1'], ['c1']), { ok: false, reason: 'unavailable' });
  for (let i = 0; i < 5; i++) assert.ok((await w.offer(['c1'], ['c2'])).ok);
  assert.deepEqual(await w.offer(['c1'], ['c2']), { ok: false, reason: 'too-many' });
  w.state.config = config({ enabled: false });
  assert.deepEqual(await w.offer(['c1'], ['c2']), { ok: false, reason: 'disabled' });
});

test('garde-fou déclenché : aucune offre, tentative journalisée pour l’atelier', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  w.ages.set(BOB, { joinedAt: new Date(START - 2 * DAY), createdAt: new Date(START - 2 * DAY) });
  assert.deepEqual(await w.offer(['c1'], ['c2'], ADA, BOB, 'req-x'), { ok: false, reason: 'guard', guard: 'target-new-member' });
  assert.deepEqual(await w.offer(['c1'], ['c2'], ADA, BOB, 'req-x'), { ok: false, reason: 'guard', guard: 'target-new-member' });
  assert.deepEqual(await w.offer(['c1'], ['c2'], ADA, BOB, 'req-y'), { ok: false, reason: 'guard', guard: 'target-new-member' });
  assert.deepEqual(w.blocked, ['target-new-member'], 'une tentative par heure et par destinataire');
  assert.deepEqual([...w.store.trades.values()].map(trade => trade.status), ['blocked']);
  w.state.now += 3_600_000;
  assert.deepEqual(await w.offer(['c1'], ['c2'], ADA, BOB, 'req-z'), { ok: false, reason: 'guard', guard: 'target-new-member' });
  assert.equal(w.blocked.length, 2);
  w.state.now = START;
  assert.equal((await w.service.reserved(GUILD, ADA)).size, 0);
  assert.deepEqual(w.events, []);
});

test('deux offres simultanées sur la même copie : une seule tient', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2', 'c2');
  const results = await Promise.all([w.offer(['c1'], ['c2']), w.offer(['c1'], ['c2'])]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.deepEqual([...(await w.service.reserved(GUILD, ADA))], [['c1', 1]]);
});

test('accepter échange les cartes des deux côtés en une fois, un renvoi ne rejoue rien', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1', 'r1');
  w.give(BOB, 'c2', 'r2', 'r2');
  const proposed = await w.offer(['c1', 'r1'], ['r2', 'c2']);
  assert.ok(proposed.ok);
  const accepted = await w.service.accept(GUILD, BOB, proposed.trade.tradeId);
  assert.ok(accepted.ok && accepted.trade.status === 'completed' && accepted.trade.weekKey === 'W0');
  assert.deepEqual(w.cards(ADA), { r2: 1, c2: 1 });
  assert.deepEqual(w.cards(BOB), { r2: 1, c1: 1, r1: 1 });
  assert.deepEqual(w.events.map(([event]) => event), ['offer', 'accepted']);

  const replay = await w.service.accept(GUILD, BOB, proposed.trade.tradeId);
  assert.ok(replay.ok && replay.replayed);
  assert.deepEqual(w.cards(BOB), { r2: 1, c1: 1, r1: 1 });
  assert.equal((await w.service.reserved(GUILD, ADA)).size, 0);
  assert.deepEqual(await w.service.accept(GUILD, ADA, proposed.trade.tradeId), { ok: false, reason: 'trade' }, 'seul le destinataire accepte');
});

test('limite hebdomadaire d’échanges conclus, des deux côtés', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  const first = await w.offer(['c1'], ['c2']);
  const second = await w.offer(['c1'], ['c2']);
  assert.ok(first.ok && second.ok);
  assert.ok((await w.service.accept(GUILD, BOB, first.trade.tradeId)).ok);
  assert.deepEqual(await w.service.accept(GUILD, BOB, second.trade.tradeId), { ok: false, reason: 'limit' });
  assert.deepEqual(await w.offer(['c2'], ['c2'], ADA, BOB), { ok: false, reason: 'limit' });
  w.state.now += 7 * DAY;
  w.state.config = config({ weeklyTradeLimit: 1 });
  assert.deepEqual(await w.service.accept(GUILD, BOB, second.trade.tradeId), { ok: false, reason: 'expired' });
});

const WEEK = 'W0';
const holderIds = async (w: ReturnType<typeof tradeWorld>, userId: string) => (await w.quota.holders(GUILD, userId, WEEK)).map(holder => holder.tradeId);
const completedBy = (w: ReturnType<typeof tradeWorld>, userId: string) =>
  [...w.store.trades.values()].filter(trade => trade.status === 'completed' && (trade.fromUserId === userId || trade.toUserId === userId)).length;

test('acceptations simultanées d’offres distinctes : le quota hebdomadaire n’est jamais dépassé', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2');
  w.give(CLAIRE, 'c2');
  const toBob = await w.offer(['c1'], ['c2'], ADA, BOB);
  const toClaire = await w.offer(['c1'], ['c2'], ADA, CLAIRE);
  assert.ok(toBob.ok && toClaire.ok);

  const outcomes = await Promise.all([w.service.accept(GUILD, BOB, toBob.trade.tradeId), w.service.accept(GUILD, CLAIRE, toClaire.trade.tradeId)]);
  assert.deepEqual(outcomes.map(outcome => (outcome.ok ? 'ok' : outcome.reason)).sort(), ['limit', 'ok']);
  assert.equal(completedBy(w, ADA), 1);
  const winner = outcomes[0].ok ? toBob.trade.tradeId : toClaire.trade.tradeId;
  const loser = winner === toBob.trade.tradeId ? toClaire.trade : toBob.trade;
  assert.deepEqual(await holderIds(w, ADA), [winner]);
  assert.deepEqual(await holderIds(w, loser.toUserId), [], 'la place prise chez l’autre membre est rendue');
  assert.equal(w.store.trades.get(loser.tradeId)?.status, 'pending');
});

test('double clic sur la même offre : une seule place prise, un seul échange', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  const outcomes = await Promise.all([w.service.accept(GUILD, BOB, proposed.trade.tradeId), w.service.accept(GUILD, BOB, proposed.trade.tradeId)]);
  assert.equal(outcomes.filter(outcome => outcome.ok).length, 1);
  assert.deepEqual(w.cards(BOB), { c1: 1 });
  assert.deepEqual(await holderIds(w, ADA), [proposed.trade.tradeId]);
  assert.deepEqual(await holderIds(w, BOB), [proposed.trade.tradeId]);
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: true, trade: w.store.trades.get(proposed.trade.tradeId), replayed: true });
});

test('une place prise chez un seul des deux membres est rendue quand l’autre est complet', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1');
  w.give(BOB, 'c2', 'c2');
  w.give(DAN, 'c1');
  const busy = await w.offer(['c2'], ['c1'], BOB, DAN);
  const proposed = await w.offer(['c1'], ['c2'], ADA, BOB);
  assert.ok(busy.ok && proposed.ok);
  assert.ok(await w.quota.reserve(GUILD, BOB, WEEK, busy.trade.tradeId, 1, [], new Date(w.state.now)), 'acceptation de BOB ↔ DAN en cours');

  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'limit' });
  assert.deepEqual(await holderIds(w, ADA), []);
  assert.deepEqual(await holderIds(w, BOB), [busy.trade.tradeId]);
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'pending');
  assert.deepEqual(w.cards(ADA), { c1: 1 });
});

test('règlement en échec : les deux places sont rendues et resservent la même semaine', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const failing = await w.offer(['c1'], ['c2']);
  assert.ok(failing.ok);
  w.inventory.member(ADA).cards = [];
  assert.deepEqual(await w.service.accept(GUILD, BOB, failing.trade.tradeId), { ok: false, reason: 'unavailable' });
  assert.equal(w.store.trades.get(failing.trade.tradeId)?.status, 'failed');
  assert.deepEqual(await holderIds(w, ADA), []);
  assert.deepEqual(await holderIds(w, BOB), []);

  w.give(ADA, 'c1');
  const retry = await w.offer(['c1'], ['c2']);
  assert.ok(retry.ok);
  assert.ok((await w.service.accept(GUILD, BOB, retry.trade.tradeId)).ok);
  assert.equal(completedBy(w, ADA), 1);
});

test('panne au règlement avec quota : la reprise termine sur la place déjà prise, sans en prendre une autre', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  const first = await w.offer(['c1'], ['c2']);
  const second = await w.offer(['c1'], ['c2']);
  assert.ok(first.ok && second.ok);
  const take = w.inventory.apply.bind(w.inventory);
  let calls = 0;
  w.inventory.apply = async (...args) => (++calls === 2 ? Promise.reject(new Error('panne Mongo simulée')) : take(...args));
  assert.deepEqual(await w.service.accept(GUILD, BOB, first.trade.tradeId), { ok: false, reason: 'busy' });
  assert.deepEqual(await w.service.accept(GUILD, BOB, second.trade.tradeId), { ok: false, reason: 'limit' }, 'la place reste prise pendant la reprise');

  w.state.now += 60_000;
  await w.service.maintain();
  assert.equal(w.store.trades.get(first.trade.tradeId)?.status, 'completed');
  assert.equal(w.store.trades.get(first.trade.tradeId)?.weekKey, WEEK);
  assert.deepEqual(await holderIds(w, ADA), [first.trade.tradeId]);
  assert.deepEqual(await w.service.accept(GUILD, BOB, second.trade.tradeId), { ok: false, reason: 'limit' });
});

test('une place restée prise par une offre close est récupérée au lieu de bloquer la semaine', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  const abandoned = await w.offer(['c1'], ['c2']);
  const next = await w.offer(['c1'], ['c2']);
  assert.ok(abandoned.ok && next.ok);
  await w.quota.reserve(GUILD, ADA, WEEK, abandoned.trade.tradeId, 1, [], new Date(w.state.now));
  assert.ok((await w.service.cancel(GUILD, ADA, abandoned.trade.tradeId)).ok);

  assert.ok((await w.service.accept(GUILD, BOB, next.trade.tradeId)).ok);
  assert.deepEqual(await holderIds(w, ADA), [next.trade.tradeId]);
});

test('prise de bail en échec après la réservation : les deux places sont rendues, l’erreur remonte', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  const broken = await w.offer(['c1'], ['c2']);
  const next = await w.offer(['c1'], ['c2']);
  assert.ok(broken.ok && next.ok);
  const transition = w.store.transition.bind(w.store);
  let failures = 1;
  w.store.transition = async (...args) => (failures-- > 0 ? Promise.reject(new Error('panne Mongo simulée')) : transition(...args));

  await assert.rejects(w.service.accept(GUILD, BOB, broken.trade.tradeId), /panne Mongo simulée/);
  assert.equal(w.store.trades.get(broken.trade.tradeId)?.status, 'pending');
  assert.deepEqual(await holderIds(w, ADA), []);
  assert.deepEqual(await holderIds(w, BOB), []);
  assert.ok((await w.service.accept(GUILD, BOB, next.trade.tradeId)).ok);
});

test('réservation orpheline d’une offre restée en attente (crash avant la prise de bail) : reprise passé le délai de grâce', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 1 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  const orphan = await w.offer(['c1'], ['c2']);
  const next = await w.offer(['c1'], ['c2']);
  assert.ok(orphan.ok && next.ok);
  await w.quota.reserve(GUILD, ADA, WEEK, orphan.trade.tradeId, 1, [], new Date(w.state.now));
  await w.quota.reserve(GUILD, BOB, WEEK, orphan.trade.tradeId, 1, [], new Date(w.state.now));

  assert.deepEqual(await w.service.accept(GUILD, BOB, next.trade.tradeId), { ok: false, reason: 'limit' }, 'une acceptation peut encore être en cours');
  w.state.now += 5 * 60_000 + 1;
  assert.ok((await w.service.accept(GUILD, BOB, next.trade.tradeId)).ok);
  assert.deepEqual(await holderIds(w, ADA), [next.trade.tradeId]);
  assert.deepEqual(await holderIds(w, BOB), [next.trade.tradeId]);
  assert.ok((await w.service.accept(GUILD, BOB, orphan.trade.tradeId)).ok === false, 'l’offre orpheline ne passe plus : la semaine est pleine');
});

test('échanges illimités (limite 0) : aucune place réservée, aucun refus', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 0 });
  w.give(ADA, 'c1', 'c1', 'c1');
  w.give(BOB, 'c2', 'c2', 'c2');
  for (let round = 0; round < 3; round++) {
    const proposed = await w.offer(['c1'], ['c2']);
    assert.ok(proposed.ok);
    assert.ok((await w.service.accept(GUILD, BOB, proposed.trade.tradeId)).ok);
  }
  assert.equal(completedBy(w, ADA), 3);
  assert.equal(w.quota.writes, 0);
});

test('limite posée en cours de semaine : les échanges déjà conclus comptent', async () => {
  const w = tradeWorld({ weeklyTradeLimit: 0 });
  w.give(ADA, 'c1', 'c1');
  w.give(BOB, 'c2', 'c2');
  w.give(CLAIRE, 'c2');
  const done = await w.offer(['c1'], ['c2'], ADA, BOB);
  const later = await w.offer(['c1'], ['c2'], ADA, CLAIRE);
  assert.ok(done.ok && later.ok);
  assert.ok((await w.service.accept(GUILD, BOB, done.trade.tradeId)).ok);
  w.state.config = config({ weeklyTradeLimit: 1 });
  assert.deepEqual(await w.service.accept(GUILD, CLAIRE, later.trade.tradeId), { ok: false, reason: 'limit' });
});

test('carte du destinataire partie entre-temps : refus, l’offre reste ouverte', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  w.inventory.member(BOB).cards = [];
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'unavailable' });
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'pending');
});

test('carte offerte disparue au règlement : le destinataire récupère sa carte, personne ne perd rien', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  w.inventory.member(ADA).cards = [];
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'unavailable' });
  const trade = w.store.trades.get(proposed.trade.tradeId)!;
  assert.equal(trade.status, 'failed');
  assert.deepEqual(w.cards(BOB), { c2: 1 });
  assert.deepEqual(w.cards(ADA), {});
  assert.deepEqual(w.events.map(([event]) => event), ['offer', 'failed']);
});

test('panne au milieu du règlement : reprise par le cron, sans double échange', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  const take = w.inventory.apply.bind(w.inventory);
  let calls = 0;
  w.inventory.apply = async (...args) => (++calls === 2 ? Promise.reject(new Error('panne Mongo simulée')) : take(...args));
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'busy' });
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'accepting');
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'busy' });

  await w.service.maintain();
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'accepting', 'bail encore valide : pas de reprise');
  w.state.now += 60_000;
  await w.service.maintain();
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'completed');
  assert.deepEqual(w.cards(ADA), { c2: 1 });
  assert.deepEqual(w.cards(BOB), { c1: 1 });
  await w.service.maintain();
  assert.deepEqual(w.cards(BOB), { c1: 1 });
});

test('bail perdu pendant le règlement : la reprise termine seule, le premier règlement s’arrête', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  const take = w.inventory.apply.bind(w.inventory);
  let stalled = false;
  w.inventory.apply = async (guildId, userId, receipt, remove, add, at) => {
    if (receipt.endsWith(':swap') && !stalled) {
      stalled = true;
      w.state.now += 60_000;
      await w.service.maintain();
    }
    return take(guildId, userId, receipt, remove, add, at);
  };
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'busy' });
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'completed');
  assert.deepEqual(w.cards(ADA), { c2: 1 });
  assert.deepEqual(w.cards(BOB), { c1: 1 });
  assert.deepEqual(w.events.map(([event]) => event), ['offer', 'accepted']);
});

test('échec repris après un échange déjà passé chez le proposant : on termine, sans rendre la carte en double', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  const { tradeId } = proposed.trade;
  await w.inventory.apply(GUILD, BOB, `tcg-trade:${tradeId}:out`, ['c2'], [], new Date(START));
  await w.inventory.apply(GUILD, ADA, `tcg-trade:${tradeId}:swap`, ['c1'], ['c2'], new Date(START));
  Object.assign(w.store.trades.get(tradeId)!, { status: 'failing', failure: 'missing', leaseUntil: new Date(START - 1) });
  await w.service.maintain();
  assert.equal(w.store.trades.get(tradeId)?.status, 'completed');
  assert.deepEqual(w.cards(ADA), { c2: 1 });
  assert.deepEqual(w.cards(BOB), { c1: 1 });
});

test('refuser, annuler et contre-proposer : chaque offre ne se règle qu’une fois', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1', 'r1');
  w.give(BOB, 'c2', 'r2');
  const refused = await w.offer(['c1'], ['c2']);
  assert.ok(refused.ok);
  assert.ok((await w.service.refuse(GUILD, BOB, refused.trade.tradeId)).ok);
  assert.deepEqual(await w.service.accept(GUILD, BOB, refused.trade.tradeId), { ok: false, reason: 'trade' });

  const cancelled = await w.offer(['c1'], ['c2']);
  assert.ok(cancelled.ok);
  assert.deepEqual(await w.service.cancel(GUILD, BOB, cancelled.trade.tradeId), { ok: false, reason: 'trade' }, 'seul l’auteur annule');
  assert.ok((await w.service.cancel(GUILD, ADA, cancelled.trade.tradeId)).ok);

  const original = await w.offer(['c1'], ['c2']);
  assert.ok(original.ok);
  const counter = await w.service.counter(GUILD, BOB, original.trade.tradeId, { requestId: 'contre', offered: ['r2'], requested: ['r1'] });
  assert.ok(counter.ok && counter.trade.fromUserId === BOB && counter.trade.parentTradeId === original.trade.tradeId);
  assert.equal(w.store.trades.get(original.trade.tradeId)?.status, 'countered');
  assert.equal((await w.service.reserved(GUILD, ADA)).size, 0, 'l’offre contrée libère ses cartes');
  const replay = await w.service.counter(GUILD, BOB, original.trade.tradeId, { requestId: 'contre', offered: ['r2'], requested: ['r1'] });
  assert.ok(replay.ok && replay.replayed);
  assert.ok((await w.service.accept(GUILD, ADA, counter.trade.tradeId)).ok);
  assert.deepEqual(w.cards(ADA), { c1: 1, r2: 1 });
  assert.deepEqual(w.cards(BOB), { c2: 1, r1: 1 });
  assert.deepEqual(
    w.events.map(([event]) => event),
    ['offer', 'refused', 'offer', 'offer', 'counter', 'accepted'],
  );
});

test('une contre-offre peut redemander la carte offerte, même en un seul exemplaire', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1', 'r1');
  w.give(BOB, 'r2', 'c2');
  const original = await w.offer(['c1'], ['c2']);
  assert.ok(original.ok);
  const counter = await w.service.counter(GUILD, BOB, original.trade.tradeId, { requestId: 'contre', offered: ['c2', 'r2'], requested: ['c1', 'r1'] });
  assert.ok(counter.ok, 'la carte réservée par l’offre d’origine se redemande');
  assert.equal(w.store.trades.get(original.trade.tradeId)?.status, 'countered');
  assert.ok((await w.service.accept(GUILD, ADA, counter.trade.tradeId)).ok);
  assert.deepEqual(w.cards(ADA), { c2: 1, r2: 1 });
  assert.deepEqual(w.cards(BOB), { c1: 1, r1: 1 });
});

test('la carte offerte reste réservée pour tous sauf le destinataire qui contre-propose', () => {
  const offers = [{ tradeId: 't1', toUserId: BOB, status: 'pending', offered: ['c1'] }];
  assert.equal(reservedExcept(offers, null).get('c1'), 1);
  assert.equal(reservedExcept(offers, { tradeId: 't1', toUserId: 'eve' }).get('c1'), 1);
  assert.equal(reservedExcept(offers, { tradeId: 't1', toUserId: BOB }).get('c1'), undefined);
  assert.equal(reservedExcept([{ ...offers[0], status: 'accepting' }], { tradeId: 't1', toUserId: BOB }).get('c1'), 1);
});

test('une offre expire après 72 h et libère ses cartes', async () => {
  const w = tradeWorld();
  w.give(ADA, 'c1');
  w.give(BOB, 'c2');
  const proposed = await w.offer(['c1'], ['c2']);
  assert.ok(proposed.ok);
  w.state.now += TCG_TRADE_TTL_MS;
  assert.deepEqual(await w.service.accept(GUILD, BOB, proposed.trade.tradeId), { ok: false, reason: 'expired' });
  await w.service.maintain();
  assert.equal(w.store.trades.get(proposed.trade.tradeId)?.status, 'expired');
  assert.equal((await w.service.reserved(GUILD, ADA)).size, 0);
  assert.ok((await w.offer(['c1'], ['c2'])).ok);
});

test('exchangeCards retire puis ajoute, une carte à zéro disparaît', () => {
  const at = new Date(START);
  const owned = [
    { cardId: 'a', count: 1, firstObtainedAt: at },
    { cardId: 'b', count: 2, firstObtainedAt: at },
  ];
  assert.deepEqual(
    exchangeCards(owned, ['a', 'b'], ['c'], at)?.map(card => [card.cardId, card.count]),
    [
      ['b', 1],
      ['c', 1],
    ],
  );
  assert.equal(exchangeCards(owned, ['a', 'a'], [], at), null);
  assert.equal(owned[0].count, 1, 'l’entrée n’est pas modifiée');
});
