import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EXPEDITION_RULES } from '../expedition.types';
import { patchExpeditionRules, storedExpeditionRules } from './expedition.rules';

test('patch strict : seuls les champs envoyés changent, le reste garde la valeur en place', () => {
  const result = patchExpeditionRules(DEFAULT_EXPEDITION_RULES, { sommet: { durationMinutes: 12 * 60, fragments: { max: 20 } } });
  assert.ok('rules' in result);
  assert.equal(result.rules.sommet.durationMinutes, 720);
  assert.deepEqual(result.rules.sommet.fragments, { min: 10, max: 20 });
  assert.deepEqual(result.rules.sentier, DEFAULT_EXPEDITION_RULES.sentier);
  assert.equal(DEFAULT_EXPEDITION_RULES.sommet.durationMinutes, 24 * 60, 'les valeurs proposées ne sont jamais modifiées en place');
});

test('patch refusé en entier : champ inconnu, bornes, fourchette inversée ou aucune rareté', () => {
  const refused = [
    { sentier: { price: 10 } },
    { volcan: {} },
    { sentier: { durationMinutes: 0 } },
    { sentier: { durationMinutes: 1.5 } },
    { falaise: { boosterChancePercent: 101 } },
    { falaise: { fragments: { min: 9, max: 8 } } },
    { falaise: { rarityWeights: { common: 0, rare: 0, epic: 0 } } },
    { falaise: { rarityWeights: { mythic: 3 } } },
    { sommet: { proposedPrice: -1 } },
    null,
  ];
  for (const patch of refused) assert.ok('error' in patchExpeditionRules(DEFAULT_EXPEDITION_RULES, patch), JSON.stringify(patch));
});

test('réglages stockés : un champ absent ou devenu invalide reprend la valeur proposée', () => {
  assert.deepEqual(storedExpeditionRules(DEFAULT_EXPEDITION_RULES, undefined), DEFAULT_EXPEDITION_RULES);
  const rules = storedExpeditionRules(DEFAULT_EXPEDITION_RULES, {
    sentier: { ...DEFAULT_EXPEDITION_RULES.sentier, durationMinutes: 120 },
    falaise: { durationMinutes: -5 },
  });
  assert.equal(rules.sentier.durationMinutes, 120);
  assert.deepEqual(rules.falaise, DEFAULT_EXPEDITION_RULES.falaise);
  assert.deepEqual(rules.sommet, DEFAULT_EXPEDITION_RULES.sommet);
});
