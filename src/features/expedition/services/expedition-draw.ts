import { EXPEDITION_RARITIES, type ExpeditionCategoryRules, type ExpeditionDraw, type MountainRarity } from '../expedition.types';

export interface DrawableMountain {
  id: string;
  rarity: MountainRarity;
  owned: boolean;
}

/** Tirage uniforme dans [0, 1[. */
export type Random = () => number;

const pickIndex = (length: number, random: Random) => Math.min(length - 1, Math.floor(random() * length));

function pickRarity(weights: Record<MountainRarity, number>, allowed: readonly MountainRarity[], random: Random): MountainRarity {
  const total = allowed.reduce((sum, rarity) => sum + weights[rarity], 0);
  let roll = random() * total;
  for (const rarity of allowed) {
    roll -= weights[rarity];
    if (roll < 0) return rarity;
  }
  return allowed[allowed.length - 1];
}

/**
 * Rareté tirée parmi celles de la catégorie où il reste une montagne à découvrir (poids renormalisés), puis montagne
 * au hasard dans cette rareté. Tout est déjà découvert dans la catégorie : un doublon, tiré de la même façon.
 */
export function drawExpedition(rules: ExpeditionCategoryRules, mountains: readonly DrawableMountain[], random: Random): ExpeditionDraw {
  const weighted = EXPEDITION_RARITIES.filter(rarity => rules.rarityWeights[rarity] > 0 && mountains.some(mountain => mountain.rarity === rarity));
  if (weighted.length === 0) throw new Error('Aucune montagne tirable dans cette catégorie');

  const undiscovered = weighted.filter(rarity => mountains.some(mountain => mountain.rarity === rarity && !mountain.owned));
  const isNew = undiscovered.length > 0;
  const rarity = pickRarity(rules.rarityWeights, isNew ? undiscovered : weighted, random);
  const pool = mountains.filter(mountain => mountain.rarity === rarity && (!isNew || !mountain.owned));
  const mountain = pool[pickIndex(pool.length, random)];

  const { min, max } = rules.fragments;
  return {
    mountainId: mountain.id,
    rarity,
    isNew,
    fragments: min + pickIndex(max - min + 1, random),
    booster: random() * 100 < rules.boosterChancePercent,
  };
}
