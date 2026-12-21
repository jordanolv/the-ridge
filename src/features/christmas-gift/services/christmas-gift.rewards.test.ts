import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHRISTMAS_GIFT_MONEY_STEP, CHRISTMAS_GIFT_TABLE, drawChristmasGift } from './christmas-gift.rewards';

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

test('même le plus petit cadeau est généreux : monnaie, plusieurs packs, expéditions Falaise et Sommet', () => {
  const random = seeded(2026);
  for (let i = 0; i < 20_000; i++) {
    const { rewards } = drawChristmasGift(random);
    assert.ok(rewards.money >= 120, `monnaie ${rewards.money}`);
    assert.equal(rewards.money % CHRISTMAS_GIFT_MONEY_STEP, 0);
    assert.ok(rewards.packs.falaise + rewards.packs.sommet >= 3);
    assert.ok(rewards.packs.sommet >= 1);
    assert.ok(rewards.tickets.falaise >= 2);
    assert.ok(rewards.tickets.sommet >= 1);
  }
});

test('les bornes du hasard tombent dans le palier tiré', () => {
  const lowest = drawChristmasGift(() => 0);
  assert.deepEqual(lowest, { tier: 'genereux', rewards: { money: 120, packs: { falaise: 2, sommet: 1 }, tickets: { falaise: 2, sommet: 1 } } });
  const highest = drawChristmasGift(() => 1);
  assert.deepEqual(highest, { tier: 'jackpot', rewards: { money: 1000, packs: { falaise: 3, sommet: 6 }, tickets: { falaise: 5, sommet: 6 } } });
});

test('chaque palier rare monte nettement au-dessus du précédent', () => {
  for (let i = 1; i < CHRISTMAS_GIFT_TABLE.length; i++) {
    const previous = CHRISTMAS_GIFT_TABLE[i - 1];
    const tier = CHRISTMAS_GIFT_TABLE[i];
    assert.ok(tier.money.min > previous.money.max, `${tier.id} commence au-dessus de ${previous.id}`);
    assert.ok(tier.packs.sommet.min >= previous.packs.sommet.max);
    assert.ok(tier.weight < previous.weight);
  }
});

test('les paliers sortent à peu près selon leurs poids', () => {
  const random = seeded(7);
  const counts = new Map<string, number>();
  const draws = 40_000;
  for (let i = 0; i < draws; i++) {
    const { tier } = drawChristmasGift(random);
    counts.set(tier, (counts.get(tier) ?? 0) + 1);
  }
  const total = CHRISTMAS_GIFT_TABLE.reduce((sum, tier) => sum + tier.weight, 0);
  for (const tier of CHRISTMAS_GIFT_TABLE) {
    const share = (counts.get(tier.id) ?? 0) / draws;
    assert.ok(Math.abs(share - tier.weight / total) < 0.015, `${tier.id} : ${share}`);
  }
});
