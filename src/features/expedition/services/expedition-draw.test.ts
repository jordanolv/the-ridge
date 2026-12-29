import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EXPEDITION_RULES, EXPEDITION_CATEGORIES, type ExpeditionCategoryRules } from '../expedition.types';
import { drawExpedition, type DrawableMountain } from './expedition-draw';

const sequence = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length];
};

const catalog = (owned: readonly string[] = []): DrawableMountain[] =>
  [
    { id: 'c1', rarity: 'common' as const },
    { id: 'c2', rarity: 'common' as const },
    { id: 'r1', rarity: 'rare' as const },
    { id: 'r2', rarity: 'rare' as const },
    { id: 'e1', rarity: 'epic' as const },
    { id: 'l1', rarity: 'legendary' as const },
  ].map(mountain => ({ ...mountain, owned: owned.includes(mountain.id) }));

const rules = (patch: Partial<ExpeditionCategoryRules> = {}): ExpeditionCategoryRules => ({ ...DEFAULT_EXPEDITION_RULES.falaise, ...patch });

test('durées proposées : 4 h, 8 h et 24 h, et chaque catégorie ne tire que ses raretés', () => {
  assert.deepEqual(
    EXPEDITION_CATEGORIES.map(category => DEFAULT_EXPEDITION_RULES[category].durationMinutes),
    [4 * 60, 8 * 60, 24 * 60],
  );
  for (const category of EXPEDITION_CATEGORIES) {
    const allowed = new Set(Object.entries(DEFAULT_EXPEDITION_RULES[category].rarityWeights).filter(([, weight]) => weight > 0).map(([rarity]) => rarity));
    for (let step = 0; step < 100; step++) {
      const draw = drawExpedition(DEFAULT_EXPEDITION_RULES[category], catalog(), sequence(step / 100, 0.5, 0.5, 0.99));
      assert.ok(allowed.has(draw.rarity), `${category} a tiré ${draw.rarity}`);
    }
  }
});

test('la rareté suit les poids : le bas du tirage tombe sur la première rareté, le haut sur la dernière', () => {
  const weights = rules({ rarityWeights: { common: 30, rare: 50, epic: 20, legendary: 0 } });
  assert.equal(drawExpedition(weights, catalog(), sequence(0, 0, 0, 0.99)).rarity, 'common');
  assert.equal(drawExpedition(weights, catalog(), sequence(0.29, 0, 0, 0.99)).rarity, 'common');
  assert.equal(drawExpedition(weights, catalog(), sequence(0.3, 0, 0, 0.99)).rarity, 'rare');
  assert.equal(drawExpedition(weights, catalog(), sequence(0.79, 0, 0, 0.99)).rarity, 'rare');
  assert.equal(drawExpedition(weights, catalog(), sequence(0.8, 0, 0, 0.99)).rarity, 'epic');
  assert.equal(drawExpedition(weights, catalog(), sequence(0.999, 0, 0, 0.99)).rarity, 'epic');
});

test('une montagne déjà possédée n’est pas tirée tant qu’il en reste à découvrir', () => {
  const owned = ['c1', 'r1'];
  for (let step = 0; step < 50; step++) {
    const draw = drawExpedition(rules(), catalog(owned), sequence(step / 50, step / 50, 0, 0.99));
    assert.equal(draw.isNew, true);
    assert.ok(!owned.includes(draw.mountainId), `${draw.mountainId} déjà possédée`);
  }
});

test('une rareté entièrement découverte sort du tirage : les poids restants sont renormalisés', () => {
  const draw = drawExpedition(rules({ rarityWeights: { common: 90, rare: 10, epic: 0, legendary: 0 } }), catalog(['c1', 'c2']), sequence(0, 0, 0, 0.99));
  assert.equal(draw.rarity, 'rare');
  assert.equal(draw.isNew, true);
});

test('tout est découvert dans la catégorie : un doublon, signalé comme tel', () => {
  const draw = drawExpedition(rules({ rarityWeights: { common: 1, rare: 0, epic: 0, legendary: 0 } }), catalog(['c1', 'c2']), sequence(0.6, 0.6, 0, 0.99));
  assert.equal(draw.isNew, false);
  assert.equal(draw.rarity, 'common');
  assert.equal(draw.mountainId, 'c2');
});

test('fragments dans la fourchette, bornes comprises, et booster selon la chance', () => {
  const range = rules({ fragments: { min: 4, max: 8 }, boosterChancePercent: 8 });
  assert.equal(drawExpedition(range, catalog(), sequence(0, 0, 0, 0.5)).fragments, 4);
  assert.equal(drawExpedition(range, catalog(), sequence(0, 0, 0.9999, 0.5)).fragments, 8);
  assert.equal(drawExpedition(range, catalog(), sequence(0, 0, 0, 0.0799)).booster, true);
  assert.equal(drawExpedition(range, catalog(), sequence(0, 0, 0, 0.08)).booster, false);
  assert.equal(drawExpedition(rules({ boosterChancePercent: 0 }), catalog(), sequence(0, 0, 0, 0)).booster, false);
});
