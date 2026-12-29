import {
  EXPEDITION_CATEGORIES,
  EXPEDITION_RARITIES,
  type ExpeditionCategory,
  type ExpeditionCategoryRules,
  type ExpeditionRules,
  type MountainRarity,
} from '../expedition.types';

export const EXPEDITION_MAX_DURATION_MINUTES = 7 * 24 * 60;
export const EXPEDITION_MAX_WEIGHT = 1000;
export const EXPEDITION_MAX_FRAGMENTS = 1000;
export const EXPEDITION_MAX_PRICE = 100_000;

export type ExpeditionRulesResult = { ok: true; rules: ExpeditionRules } | { ok: false; error: string };

const RULE_FIELDS = ['durationMinutes', 'rarityWeights', 'fragments', 'boosterChancePercent', 'proposedPrice'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

class RuleError extends Error {}

function integer(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new RuleError(`${label} : entier entre ${min} et ${max} attendu`);
  }
  return value;
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], label: string): void {
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown) throw new RuleError(`${label} : champ inconnu « ${unknown} »`);
}

function weights(value: unknown, current: Record<MountainRarity, number>, label: string): Record<MountainRarity, number> {
  if (!isRecord(value)) throw new RuleError(`${label} : objet attendu`);
  onlyKeys(value, EXPEDITION_RARITIES, label);
  const next = { ...current };
  for (const rarity of EXPEDITION_RARITIES) if (rarity in value) next[rarity] = integer(value[rarity], `${label}.${rarity}`, 0, EXPEDITION_MAX_WEIGHT);
  if (EXPEDITION_RARITIES.every(rarity => next[rarity] === 0)) throw new RuleError(`${label} : au moins une rareté doit avoir un poids`);
  return next;
}

function fragments(value: unknown, current: ExpeditionCategoryRules['fragments'], label: string): ExpeditionCategoryRules['fragments'] {
  if (!isRecord(value)) throw new RuleError(`${label} : objet attendu`);
  onlyKeys(value, ['min', 'max'], label);
  const min = 'min' in value ? integer(value.min, `${label}.min`, 0, EXPEDITION_MAX_FRAGMENTS) : current.min;
  const max = 'max' in value ? integer(value.max, `${label}.max`, 0, EXPEDITION_MAX_FRAGMENTS) : current.max;
  if (min > max) throw new RuleError(`${label} : le minimum dépasse le maximum`);
  return { min, max };
}

function chance(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) throw new RuleError(`${label} : pourcentage entre 0 et 100 attendu`);
  return value;
}

function categoryRules(category: ExpeditionCategory, value: unknown, current: ExpeditionCategoryRules): ExpeditionCategoryRules {
  if (!isRecord(value)) throw new RuleError(`${category} : objet attendu`);
  onlyKeys(value, RULE_FIELDS, category);
  return {
    durationMinutes: 'durationMinutes' in value ? integer(value.durationMinutes, `${category}.durationMinutes`, 1, EXPEDITION_MAX_DURATION_MINUTES) : current.durationMinutes,
    rarityWeights: 'rarityWeights' in value ? weights(value.rarityWeights, current.rarityWeights, `${category}.rarityWeights`) : current.rarityWeights,
    fragments: 'fragments' in value ? fragments(value.fragments, current.fragments, `${category}.fragments`) : current.fragments,
    boosterChancePercent: 'boosterChancePercent' in value ? chance(value.boosterChancePercent, `${category}.boosterChancePercent`) : current.boosterChancePercent,
    proposedPrice: 'proposedPrice' in value ? integer(value.proposedPrice, `${category}.proposedPrice`, 0, EXPEDITION_MAX_PRICE) : current.proposedPrice,
  };
}

/** Patch strict : un champ inconnu ou hors bornes refuse tout le patch, rien n'est appliqué à moitié. */
export function patchExpeditionRules(current: ExpeditionRules, patch: unknown): ExpeditionRulesResult {
  try {
    if (!isRecord(patch)) throw new RuleError('objet attendu');
    onlyKeys(patch, EXPEDITION_CATEGORIES, 'catégories');
    const rules = { ...current };
    for (const category of EXPEDITION_CATEGORIES) if (category in patch) rules[category] = categoryRules(category, patch[category], current[category]);
    return { ok: true, rules };
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Réglages stockés relus avec les valeurs par défaut : un champ absent ou devenu invalide reprend la valeur proposée. */
export function storedExpeditionRules(defaults: ExpeditionRules, stored: unknown): ExpeditionRules {
  if (!isRecord(stored)) return defaults;
  const rules = { ...defaults };
  for (const category of EXPEDITION_CATEGORIES) {
    const result = patchExpeditionRules(defaults, { [category]: stored[category] });
    if (category in stored && 'rules' in result) rules[category] = result.rules[category];
  }
  return rules;
}
