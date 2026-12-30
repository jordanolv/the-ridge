import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TCG_DEFAULT_DUPLICATE_FRAGMENTS, type TcgConfigView, type TcgRarity } from '../tcg.types';
import { MemoryTcgInventory } from '../testing/tcg-opening-fakes';
import { tcgConfigFields } from './tcg-booster.rules';
import { duplicatesOf } from './tcg-player.service';
import { fragmentGain, planRecycle, voiceFragments } from './tcg-rewards.rules';
import { TcgRewardsService } from './tcg-rewards.service';

const GUILD = 'g';
const MEMBER = 'm';

const config = (patch: Partial<TcgConfigView> = {}): TcgConfigView => ({
  enabled: true,
  transitionDoneAt: '2026-12-21T00:00:00.000Z',
  boosterPrice: 25,
  cardsPerBooster: 5,
  weeklyTradeLimit: 2,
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

function rewardsWorld(options: { config?: Partial<TcgConfigView>; rarities?: Record<string, TcgRarity>; reserved?: Record<string, number>; roll?: number } = {}) {
  const inventory = new MemoryTcgInventory();
  let now = Date.parse('2026-12-23T12:00:00Z');
  const state = { config: config(options.config), roll: options.roll ?? 0.5 };
  const rarities = new Map(Object.entries(options.rarities ?? {}));
  const service = new TcgRewardsService({
    config: async () => state.config,
    creditFreeBoosters: (guildId, userId, count, receipt) => inventory.creditFreeBoosters(guildId, userId, count, receipt),
    addFragments: (guildId, userId, amount, perBooster) => inventory.addFragments(guildId, userId, amount, perBooster),
    recycleDuplicates: (guildId, userId, plan, perBooster) => inventory.recycleDuplicates(guildId, userId, plan, perBooster),
    ownedRarities: async () => rarities,
    reservedCards: async () => new Map(Object.entries(options.reserved ?? {})),
    weekKey: date => `${date.getUTCFullYear()}-W${Math.floor((date.getTime() - Date.UTC(2026, 11, 21)) / (7 * 86_400_000))}`,
    random: () => state.roll,
    now: () => now,
  });
  return { service, inventory, state, member: () => inventory.member(MEMBER), advance: (ms: number) => (now += ms) };
}

test('booster de la semaine : une fois par semaine, coupé à 0, rien avant la bascule', async () => {
  const world = rewardsWorld({ config: { weeklyFreeBoosters: 2 } });
  assert.deepEqual(await world.service.claimWeekly(GUILD, MEMBER), { ok: true, boosters: 2 });
  assert.deepEqual(await world.service.claimWeekly(GUILD, MEMBER), { ok: false, reason: 'already' });
  assert.equal(world.member().transitionBoosters, 2);
  world.advance(7 * 86_400_000);
  assert.equal((await world.service.claimWeekly(GUILD, MEMBER)).ok, true);
  assert.equal(world.member().transitionBoosters, 4);

  world.state.config = config({ weeklyFreeBoosters: 0 });
  world.advance(7 * 86_400_000);
  assert.deepEqual(await world.service.claimWeekly(GUILD, MEMBER), { ok: false, reason: 'off' });
  world.state.config = config({ enabled: false });
  assert.deepEqual(await world.service.claimWeekly(GUILD, MEMBER), { ok: false, reason: 'disabled' });
});

test('fragments vocaux : à la minute, convertis en boosters au choix, reste gardé', async () => {
  assert.equal(voiceFragments(3600, 4), 4);
  assert.equal(voiceFragments(899, 4), 0);
  assert.equal(voiceFragments(2700, 4), 3);
  assert.deepEqual(fragmentGain(18, 25, 20), { fragments: 3, boosters: 2 });

  const world = rewardsWorld({ config: { voiceFragmentsPerHour: 10, fragmentsPerBooster: 20 } });
  assert.deepEqual(await world.service.addVoiceFragments(GUILD, MEMBER, 1.5 * 3600), { earned: 15, fragments: 15, boosters: 0 });
  assert.deepEqual(await world.service.addVoiceFragments(GUILD, MEMBER, 3600), { earned: 10, fragments: 5, boosters: 1 });
  assert.equal(world.member().transitionBoosters, 1);
  assert.equal(world.member().fragments, 5);
  assert.deepEqual(await world.service.addVoiceFragments(GUILD, MEMBER, 60), { earned: 0, fragments: 0, boosters: 0 });

  const before = rewardsWorld({ config: { enabled: false } });
  assert.equal(await before.service.addVoiceFragments(GUILD, MEMBER, 3600), null);
});

test('jeux : booster direct selon la chance réglée, jamais avant la bascule', async () => {
  const lucky = rewardsWorld({ config: { gameBoosterChance: 10 }, roll: 0.099 });
  assert.equal(await lucky.service.rollGameBooster(GUILD, MEMBER), true);
  assert.equal(lucky.member().transitionBoosters, 1);
  assert.equal(await rewardsWorld({ config: { gameBoosterChance: 10 }, roll: 0.1 }).service.rollGameBooster(GUILD, MEMBER), false);
  assert.equal(await rewardsWorld({ config: { gameBoosterChance: 0 }, roll: 0 }).service.rollGameBooster(GUILD, MEMBER), false);
  assert.equal(await rewardsWorld({ config: { enabled: false, gameBoosterChance: 100 }, roll: 0 }).service.rollGameBooster(GUILD, MEMBER), false);
});

test('jeux avec reçu : tirage reproductible, une reprise ne recrédite pas et ne retire pas sa chance', async () => {
  const world = rewardsWorld({ config: { gameBoosterChance: 100 }, roll: 0.99 });
  for (let i = 0; i < 3; i++) assert.equal(await world.service.rollGameBooster(GUILD, MEMBER, 'bingo:1:expeditions:booster'), true);
  assert.equal(world.member().transitionBoosters, 1);

  const chance = rewardsWorld({ config: { gameBoosterChance: 50 } });
  const receipts = Array.from({ length: 40 }, (_, i) => `bingo:${i}:expeditions:booster`);
  const first = await Promise.all(receipts.map(receipt => chance.service.rollGameBooster(GUILD, MEMBER, receipt)));
  const again = await Promise.all(receipts.map(receipt => chance.service.rollGameBooster(GUILD, MEMBER, receipt)));
  assert.deepEqual(again, first);
  assert.equal(chance.member().transitionBoosters, first.filter(Boolean).length);
  assert.ok(first.some(Boolean) && first.some(won => !won), 'le reçu fixe le tirage sans le décider d’avance');
});

test('recyclage : garde un exemplaire et les cartes réservées, rejouer ne rend rien', async () => {
  const at = new Date('2026-12-22T10:00:00Z');
  const world = rewardsWorld({
    config: { fragmentsPerBooster: 20 },
    rarities: { a: 'common', b: 'legendary', c: 'rare' },
    reserved: { c: 1 },
  });
  world.member().cards = [
    { cardId: 'a', count: 4, firstObtainedAt: at },
    { cardId: 'b', count: 2, firstObtainedAt: at },
    { cardId: 'c', count: 2, firstObtainedAt: at },
    { cardId: 'unknown', count: 5, firstObtainedAt: at },
  ];
  const first = await world.service.recycle(GUILD, MEMBER);
  assert.deepEqual(first, { ok: true, cards: 4, fragmentsGained: 3 + 30, gain: { fragments: 13, boosters: 1 } });
  assert.deepEqual(
    world.member().cards.map(card => [card.cardId, card.count]),
    [
      ['a', 1],
      ['b', 1],
      ['c', 2],
      ['unknown', 5],
    ],
  );
  assert.deepEqual(await world.service.recycle(GUILD, MEMBER), { ok: true, cards: 0, fragmentsGained: 0, gain: { fragments: 13, boosters: 0 } });
  assert.deepEqual(await rewardsWorld({ config: { enabled: false } }).service.recycle(GUILD, MEMBER), { ok: false, reason: 'disabled' });
});

test('recyclage d’une sélection : seules les cartes choisies, toujours en gardant un exemplaire et les réservées', async () => {
  const at = new Date('2026-12-22T10:00:00Z');
  const world = rewardsWorld({
    config: { fragmentsPerBooster: 20 },
    rarities: { a: 'common', b: 'legendary', c: 'rare' },
    reserved: { c: 1 },
  });
  world.member().cards = [
    { cardId: 'a', count: 4, firstObtainedAt: at },
    { cardId: 'b', count: 2, firstObtainedAt: at },
    { cardId: 'c', count: 2, firstObtainedAt: at },
  ];
  assert.deepEqual(await world.service.recycle(GUILD, MEMBER, ['b', 'c']), { ok: true, cards: 1, fragmentsGained: 30, gain: { fragments: 10, boosters: 1 } });
  assert.deepEqual(
    world.member().cards.map(card => [card.cardId, card.count]),
    [
      ['a', 4],
      ['b', 1],
      ['c', 2],
    ],
  );
  assert.deepEqual(await world.service.recycle(GUILD, MEMBER, ['b']), { ok: true, cards: 0, fragmentsGained: 0, gain: { fragments: 10, boosters: 0 } });
});

test('aperçu des doubles identique au recyclage', () => {
  const owned = [
    { cardId: 'a', count: 3 },
    { cardId: 'b', count: 1 },
  ];
  const plan = planRecycle(owned, id => (id === 'a' ? 'epic' : 'common'), new Map(), TCG_DEFAULT_DUPLICATE_FRAGMENTS);
  assert.equal(plan.cards, 2);
  assert.equal(plan.fragments, 2 * TCG_DEFAULT_DUPLICATE_FRAGMENTS.epic);
  const cards = [
    { id: 'a', rarity: 'epic' },
    { id: 'b', rarity: 'common' },
  ] as unknown as Parameters<typeof duplicatesOf>[1];
  assert.deepEqual(duplicatesOf(owned, cards, new Map(), TCG_DEFAULT_DUPLICATE_FRAGMENTS), { cards: plan.cards, fragments: plan.fragments });
});

test('réglages des gains validés, fragments des doubles en patch partiel', () => {
  const gains = tcgConfigFields({ weeklyFreeBoosters: 2, voiceFragmentsPerHour: 6, fragmentsPerBooster: 30, gameBoosterChance: 5, duplicateFragments: { epic: 10 } });
  assert.ok(gains.ok);
  assert.deepEqual(gains.value, { weeklyFreeBoosters: 2, voiceFragmentsPerHour: 6, fragmentsPerBooster: 30, gameBoosterChance: 5, duplicateFragments: { epic: 10 } });
  assert.equal(tcgConfigFields({ fragmentsPerBooster: 0 }).ok, false);
  assert.equal(tcgConfigFields({ gameBoosterChance: 101 }).ok, false);
  assert.equal(tcgConfigFields({ weeklyFreeBoosters: 11 }).ok, false);
  assert.equal(tcgConfigFields({ duplicateFragments: { mythic: 3 } }).ok, false);
  assert.equal(tcgConfigFields({ duplicateFragments: { common: -1 } }).ok, false);
  assert.equal(tcgConfigFields({ boosterPrice: 10 }).ok, false);
});
