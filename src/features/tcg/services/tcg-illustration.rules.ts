import { TCG_RARITIES, type TcgRarity } from '../tcg.types';
import {
  TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX,
  TCG_ILLUSTRATION_DEFAULT_MODEL,
  TCG_ILLUSTRATION_FRAMINGS,
  TCG_ILLUSTRATION_LOT_KINDS,
  TCG_ILLUSTRATION_SIZES,
  TCG_ILLUSTRATION_VARIANTS_MAX,
  type TcgIllustrationCatalog,
  type TcgIllustrationEntry,
  type TcgIllustrationGeneration,
  type TcgIllustrationPlan,
  type TcgIllustrationPricing,
  type TcgIllustrationRarityDirection,
} from '../tcg-illustration.types';
import { fail, has, integer, oneOf, only, run, text, type TcgRuleResult } from './tcg-catalog.rules';

const entry = (id: string, label: string, prompt: string): TcgIllustrationEntry => ({ id, label, prompt, enabled: true });

export const defaultIllustrationCatalog = (): TcgIllustrationCatalog => ({
  theme: 'Extension « Les Crêtes » : la communauté The Ridge part en expédition dans les Alpes, du camp de base jusqu’aux sommets.',
  stylePrompt:
    'Peinture numérique façon gouache et huile, coups de pinceau visibles, lumière d’altitude dorée, palette de bleus glacier relevée d’orange de fin de journée, brume entre les crêtes, ambiance chaleureuse et aventureuse.',
  scenes: [
    entry('camp-de-base', 'Camp de base', 'au camp de base, assis près d’un feu de camp sous un ciel étoilé, tentes éclairées de l’intérieur'),
    entry('sommet-aube', 'Sommet à l’aube', 'arrivant au sommet au lever du soleil, mer de nuages en contrebas'),
    entry('arete', 'Traversée d’arête', 'traversant une arête effilée, encordé, vent qui soulève la neige'),
    entry('refuge', 'Soirée au refuge', 'devant un refuge de montagne en pierre le soir, fenêtres chaudes, tasse fumante à la main'),
  ],
  outfits: [
    entry('alpiniste', 'Alpiniste', 'doudoune technique, baudrier, casque et piolet'),
    entry('randonnee', 'Randonnée d’été', 'tenue de randonnée légère, sac à dos, bâtons'),
    entry('ski-rando', 'Ski de randonnée', 'combinaison de ski de randonnée, peaux de phoque, lunettes relevées sur le front'),
  ],
  settings: [
    entry('glacier', 'Glacier', 'glacier bleuté aux séracs lumineux'),
    entry('meleze', 'Forêt de mélèzes', 'forêt de mélèzes dorés en automne'),
    entry('lac', 'Lac d’altitude', 'lac d’altitude turquoise reflétant les sommets'),
  ],
  rarities: TCG_RARITIES.map(rarity => ({ rarity, prompt: DEFAULT_RARITY_PROMPTS[rarity] })),
});

const DEFAULT_RARITY_PROMPTS: Record<TcgRarity, string> = {
  common: 'scène simple et calme, lumière de jour douce',
  uncommon: 'scène vivante, un détail de paysage remarquable',
  rare: 'lumière plus dramatique, ciel travaillé',
  holo: 'couleurs saturées, lumière rasante qui fait briller la neige',
  epic: 'pose héroïque, ciel spectaculaire, profondeur de champ marquée',
  illustration: 'composition narrative riche, la scène raconte une histoire',
  legendary: 'scène épique où le membre est le héros, lumière dorée, grand panorama',
  secret: 'palette chaude d’or et d’ambre dans la lumière du paysage elle-même, ambiance précieuse et rare',
};

export const defaultIllustrationPricing = (): TcgIllustrationPricing => ({
  inputPerMillion: 0.75,
  textOutputPerMillion: 3.75,
  imageOutputPerMillion: 15,
  imageOutputTokens: { '1K': 1120, '2K': 1680, '4K': 3780 },
  referenceImageTokens: 1120,
  promptTokens: 800,
  thinkingTokens: 1500,
});

export const defaultIllustrationGeneration = (): TcgIllustrationGeneration => ({
  model: TCG_ILLUSTRATION_DEFAULT_MODEL,
  imageSize: '1K',
  pricing: defaultIllustrationPricing(),
  pilotSize: 4,
  maxImagesPerLot: 120,
});

const ENTRY_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MODEL_ID = /^[a-z0-9][a-z0-9.-]{2,63}$/;
const MEMBER_ID = /^\d{15,21}$/;

export const isMemberId = (value: unknown): value is string => typeof value === 'string' && MEMBER_ID.test(value);

const slug = (label: string) =>
  label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

function entries(raw: unknown, label: string): TcgIllustrationEntry[] {
  if (!Array.isArray(raw)) fail(`${label} : liste attendue`);
  const list = raw as unknown[];
  if (list.length > TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX) fail(`${label} : ${TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX} entrées maximum`);
  const seen = new Set<string>();
  return list.map(item => {
    const fields = only(item, ['id', 'label', 'prompt', 'enabled']);
    const name = text(fields.label, `${label} : libellé`, 60, { required: true });
    const id = text(fields.id, `${label} : identifiant`, 40) || slug(name);
    if (!ENTRY_ID.test(id)) fail(`${label} : identifiant « ${id} » invalide (minuscules, chiffres et tirets)`);
    if (seen.has(id)) fail(`${label} : identifiant « ${id} » en double`);
    seen.add(id);
    if (fields.enabled !== undefined && typeof fields.enabled !== 'boolean') fail(`${label} : « actif » doit être vrai ou faux`);
    return { id, label: name, prompt: text(fields.prompt, `${label} « ${name} » : description`, 600, { required: true }), enabled: fields.enabled !== false };
  });
}

function rarityDirections(raw: unknown): TcgIllustrationRarityDirection[] {
  if (!Array.isArray(raw)) fail('Raretés : liste attendue');
  const byRarity = new Map<TcgRarity, string>();
  for (const item of raw as unknown[]) {
    const fields = only(item, ['rarity', 'prompt']);
    const rarity = oneOf(fields.rarity, TCG_RARITIES, 'Rareté');
    if (byRarity.has(rarity)) fail(`Rareté ${rarity} en double`);
    byRarity.set(rarity, text(fields.prompt, `Rareté ${rarity} : description`, 400));
  }
  return TCG_RARITIES.filter(rarity => byRarity.has(rarity)).map(rarity => ({ rarity, prompt: byRarity.get(rarity)! }));
}

function price(raw: unknown, label: string): number {
  const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000) fail(`${label} : nombre entre 0 et 1000`);
  return value as number;
}

function pricing(raw: unknown, current: TcgIllustrationPricing): TcgIllustrationPricing {
  const fields = only(raw, ['inputPerMillion', 'textOutputPerMillion', 'imageOutputPerMillion', 'imageOutputTokens', 'referenceImageTokens', 'promptTokens', 'thinkingTokens']);
  const pick = <K extends keyof TcgIllustrationPricing>(key: K) => (has(fields, key) ? fields[key] : current[key]);
  const tokens = only(pick('imageOutputTokens'), TCG_ILLUSTRATION_SIZES);
  return {
    inputPerMillion: price(pick('inputPerMillion'), 'Prix d’entrée'),
    textOutputPerMillion: price(pick('textOutputPerMillion'), 'Prix de sortie texte'),
    imageOutputPerMillion: price(pick('imageOutputPerMillion'), 'Prix de sortie image'),
    imageOutputTokens: Object.fromEntries(
      TCG_ILLUSTRATION_SIZES.map(size => [size, integer(has(tokens, size) ? tokens[size] : current.imageOutputTokens[size], `Jetons d’une image ${size}`, 1, 100_000)]),
    ) as TcgIllustrationPricing['imageOutputTokens'],
    referenceImageTokens: integer(pick('referenceImageTokens'), 'Jetons par image de référence', 0, 100_000),
    promptTokens: integer(pick('promptTokens'), 'Jetons du texte', 0, 100_000),
    thinkingTokens: integer(pick('thinkingTokens'), 'Jetons de réflexion', 0, 100_000),
  };
}

function generation(raw: unknown, current: TcgIllustrationGeneration): TcgIllustrationGeneration {
  const fields = only(raw, ['model', 'imageSize', 'pricing', 'pilotSize', 'maxImagesPerLot']);
  const pick = <K extends keyof TcgIllustrationGeneration>(key: K) => (has(fields, key) ? fields[key] : current[key]);
  const model = text(pick('model'), 'Modèle', 64, { required: true });
  if (!MODEL_ID.test(model)) fail('Modèle : identifiant Gemini attendu (ex. gemini-nano-banana-3)');
  return {
    model,
    imageSize: oneOf(pick('imageSize'), TCG_ILLUSTRATION_SIZES, 'Taille d’image'),
    pricing: has(fields, 'pricing') ? pricing(fields.pricing, current.pricing) : current.pricing,
    pilotSize: integer(pick('pilotSize'), 'Taille du lot pilote', 1, 20),
    maxImagesPerLot: integer(pick('maxImagesPerLot'), 'Images par lot', 1, 1000),
  };
}

export interface TcgIllustrationStudioFields {
  catalog: TcgIllustrationCatalog;
  generation: TcgIllustrationGeneration;
}

const CATALOG_KEYS = ['theme', 'stylePrompt', 'scenes', 'outfits', 'settings', 'rarities', 'generation'] as const;

export function illustrationStudioFields(input: unknown, current: TcgIllustrationStudioFields): TcgRuleResult<TcgIllustrationStudioFields> {
  return run(() => {
    const raw = only(input, CATALOG_KEYS);
    const catalog: TcgIllustrationCatalog = {
      theme: has(raw, 'theme') ? text(raw.theme, 'Thème de l’extension', 600, { required: true }) : current.catalog.theme,
      stylePrompt: has(raw, 'stylePrompt') ? text(raw.stylePrompt, 'Style', 1000, { required: true }) : current.catalog.stylePrompt,
      scenes: has(raw, 'scenes') ? entries(raw.scenes, 'Scènes') : current.catalog.scenes,
      outfits: has(raw, 'outfits') ? entries(raw.outfits, 'Tenues') : current.catalog.outfits,
      settings: has(raw, 'settings') ? entries(raw.settings, 'Décors') : current.catalog.settings,
      rarities: has(raw, 'rarities') ? rarityDirections(raw.rarities) : current.catalog.rarities,
    };
    return { catalog, generation: has(raw, 'generation') ? generation(raw.generation, current.generation) : current.generation };
  });
}

function idList(raw: unknown, label: string, max: number, valid: (value: string) => boolean): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(`${label} : liste attendue`);
  const list = [...new Set(raw as unknown[])];
  if (list.length > max) fail(`${label} : ${max} au maximum`);
  return list.map(value => {
    if (typeof value !== 'string' || !valid(value)) fail(`${label} : identifiant invalide`);
    return value as string;
  });
}

const PLAN_KEYS = ['kind', 'memberIds', 'sceneIds', 'outfitIds', 'settingIds', 'rarities', 'framings', 'variants'] as const;
const isEntryId = (value: string) => ENTRY_ID.test(value);

export function illustrationPlanFields(input: unknown): TcgRuleResult<TcgIllustrationPlan> {
  return run(() => {
    const raw = only(input, PLAN_KEYS);
    const plan: TcgIllustrationPlan = {
      kind: oneOf(raw.kind ?? 'pilot', TCG_ILLUSTRATION_LOT_KINDS, 'Type de lot'),
      memberIds: idList(raw.memberIds, 'Membres', 50, value => MEMBER_ID.test(value)),
      sceneIds: idList(raw.sceneIds, 'Scènes', TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX, isEntryId),
      outfitIds: idList(raw.outfitIds, 'Tenues', TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX, isEntryId),
      settingIds: idList(raw.settingIds, 'Décors', TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX, isEntryId),
      rarities: idList(raw.rarities, 'Raretés', TCG_RARITIES.length, value => TCG_RARITIES.includes(value as TcgRarity)) as TcgRarity[],
      framings: idList(raw.framings, 'Cadrages', TCG_ILLUSTRATION_FRAMINGS.length, value =>
        TCG_ILLUSTRATION_FRAMINGS.includes(value as (typeof TCG_ILLUSTRATION_FRAMINGS)[number]),
      ) as TcgIllustrationPlan['framings'],
      variants: integer(raw.variants ?? 1, 'Variantes', 1, TCG_ILLUSTRATION_VARIANTS_MAX),
    };
    if (plan.sceneIds.length === 0) fail('Choisis au moins une scène');
    if (plan.rarities.length === 0) fail('Choisis au moins une rareté');
    if (plan.framings.length === 0) fail('Choisis au moins un cadrage');
    return plan;
  });
}
