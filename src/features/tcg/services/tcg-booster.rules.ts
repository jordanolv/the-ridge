import {
  defaultTcgBoosterSlots,
  guaranteedTcgSlot,
  TCG_BOOSTER_KINDS,
  TCG_BOOSTER_CARDS,
  TCG_GUARANTEE_CAP,
  TCG_RARITY_LABELS,
  TCG_BOOSTER_STATUSES,
  TCG_RARITIES,
  TCG_SLOT_WEIGHT_MAX,
  type TcgBoosterKind,
  type TcgBoosterSlot,
  type TcgBoosterStatus,
  type TcgConfigInput,
  type TcgRarity,
} from '../tcg.types';
import { color, fail, has, integer, oneOf, only, run, text, type TcgRuleResult } from './tcg-catalog.rules';
import { isObjectIdString } from '../../../shared/utils/mongo';

export interface TcgBoosterFields {
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  kind: TcgBoosterKind;
  status: TcgBoosterStatus;
  featured: boolean;
  setIds: string[];
  price: number | null;
  sortOrder: number;
  slots: TcgBoosterSlot[];
}

const BOOSTER_KEYS = ['name', 'description', 'icon', 'accentColor', 'kind', 'status', 'featured', 'setIds', 'price', 'sortOrder', 'slots'] as const;
export const TCG_SHOP_LIMIT_MAX = 100;
const TCG_FRAGMENTS_MAX = 10_000;
export const TCG_BOOSTER_PRICE_MAX = 1000;

function setIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) fail('Séries : liste attendue');
  const ids = [...new Set(raw as unknown[])];
  if (ids.some(id => !isObjectIdString(id))) fail('Séries : identifiant inconnu');
  if (ids.length > 20) fail('Séries : 20 au plus');
  return ids as string[];
}

export function tcgGuaranteeError(slots: readonly TcgBoosterSlot[], kind: TcgBoosterKind): string | null {
  const guaranteed = guaranteedTcgSlot(slots, kind);
  if (guaranteed < 0) return null;
  return `Emplacement ${guaranteed + 1} : garantir une ${TCG_RARITY_LABELS[TCG_GUARANTEE_CAP]} ou mieux est réservé au booster exceptionnel`;
}

function slots(raw: unknown): TcgBoosterSlot[] {
  if (!Array.isArray(raw)) fail('Emplacements : liste attendue');
  const list = raw as unknown[];
  if (list.length !== TCG_BOOSTER_CARDS) fail(`Emplacements : un booster contient ${TCG_BOOSTER_CARDS} cartes`);
  return list.map((entry, index) => {
    const label = `Emplacement ${index + 1}`;
    const weights = (entry as { weights?: unknown } | null)?.weights;
    if (!Array.isArray(weights)) fail(`${label} : taux attendus`);
    const seen = new Set<string>();
    const parsed = (weights as unknown[]).flatMap(item => {
      const { rarity, weight } = (item ?? {}) as { rarity?: unknown; weight?: unknown };
      const checked = oneOf(rarity, TCG_RARITIES, `${label} : rareté`);
      if (seen.has(checked)) fail(`${label} : rareté en double`);
      seen.add(checked);
      const value = integer(weight, `${label} : poids`, 0, TCG_SLOT_WEIGHT_MAX);
      return value > 0 ? [{ rarity: checked, weight: value }] : [];
    });
    if (parsed.length === 0) fail(`${label} : au moins une rareté avec un poids`);
    return { weights: parsed };
  });
}

export function tcgBoosterFields(input: unknown, current?: TcgBoosterFields): TcgRuleResult<TcgBoosterFields> {
  return run(() => {
    const raw = only(input, BOOSTER_KEYS);
    const pick = (key: (typeof BOOSTER_KEYS)[number]) => (has(raw, key) ? raw[key] : current?.[key]);
    const price = pick('price');
    const featured = pick('featured') ?? false;
    if (typeof featured !== 'boolean') fail('Mis en avant : vrai ou faux attendu');
    const kind = oneOf(pick('kind') ?? 'standard', TCG_BOOSTER_KINDS, 'Type');
    const checkedSlots = slots(pick('slots') ?? defaultTcgBoosterSlots());
    const frozen = current !== undefined && current.status !== 'draft' && kind === current.kind;
    const guarantee = frozen ? null : tcgGuaranteeError(checkedSlots, kind);
    if (guarantee) fail(guarantee);
    return {
      name: text(pick('name'), 'Nom', 60, { required: true }),
      description: text(pick('description'), 'Description', 280),
      icon: text(pick('icon'), 'Icône', 16),
      accentColor: color(pick('accentColor') ?? '#F5C451', 'Couleur'),
      kind,
      status: oneOf(pick('status') ?? 'draft', TCG_BOOSTER_STATUSES, 'Statut'),
      featured: featured as boolean,
      setIds: setIds(pick('setIds') ?? []),
      price: price === null || price === undefined || price === '' ? null : integer(price, 'Prix', 1, TCG_BOOSTER_PRICE_MAX),
      sortOrder: integer(pick('sortOrder') ?? 0, 'Ordre', 0, 999),
      slots: checkedSlots,
    };
  });
}

const CONFIG_KEYS = [
  'shopWeeklyLimit',
  'weeklyFreeBoosters',
  'voiceFragmentsPerHour',
  'fragmentsPerBooster',
  'gameBoosterChance',
  'duplicateFragments',
  'weeklyTradeLimit',
  'tradeRarityTolerance',
  'tradeMinServerDays',
  'tradeMinAccountDays',
] as const;

function duplicateFragments(raw: unknown): Partial<Record<TcgRarity, number>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Fragments des doubles : objet attendu');
  const values = raw as Record<string, unknown>;
  if (Object.keys(values).some(key => !TCG_RARITIES.includes(key as TcgRarity))) fail('Fragments des doubles : rareté inconnue');
  return Object.fromEntries(Object.entries(values).map(([rarity, value]) => [rarity, integer(value, `Fragments ${TCG_RARITY_LABELS[rarity as TcgRarity]}`, 0, TCG_FRAGMENTS_MAX)]));
}

export function tcgConfigFields(input: unknown): TcgRuleResult<TcgConfigInput> {
  return run(() => {
    const raw = only(input, CONFIG_KEYS);
    if (!CONFIG_KEYS.some(key => has(raw, key))) fail('Rien à modifier');
    const fields: TcgConfigInput = {};
    if (has(raw, 'shopWeeklyLimit')) {
      const limit = raw.shopWeeklyLimit;
      fields.shopWeeklyLimit = limit === null || limit === '' ? null : integer(limit, 'Limite hebdomadaire', 1, TCG_SHOP_LIMIT_MAX);
    }
    if (has(raw, 'weeklyFreeBoosters')) fields.weeklyFreeBoosters = integer(raw.weeklyFreeBoosters, 'Boosters de la semaine', 0, 10);
    if (has(raw, 'voiceFragmentsPerHour')) fields.voiceFragmentsPerHour = integer(raw.voiceFragmentsPerHour, 'Fragments par heure de vocal', 0, 100);
    if (has(raw, 'fragmentsPerBooster')) fields.fragmentsPerBooster = integer(raw.fragmentsPerBooster, 'Fragments par booster', 1, TCG_FRAGMENTS_MAX);
    if (has(raw, 'gameBoosterChance')) fields.gameBoosterChance = integer(raw.gameBoosterChance, 'Chance de booster aux jeux', 0, 100);
    if (has(raw, 'duplicateFragments')) fields.duplicateFragments = duplicateFragments(raw.duplicateFragments);
    if (has(raw, 'weeklyTradeLimit')) fields.weeklyTradeLimit = integer(raw.weeklyTradeLimit, 'Échanges par semaine', 0, 50);
    if (has(raw, 'tradeRarityTolerance')) fields.tradeRarityTolerance = integer(raw.tradeRarityTolerance, 'Écart de rareté toléré', 0, 2);
    if (has(raw, 'tradeMinServerDays')) fields.tradeMinServerDays = integer(raw.tradeMinServerDays, 'Ancienneté sur le serveur', 0, 365);
    if (has(raw, 'tradeMinAccountDays')) fields.tradeMinAccountDays = integer(raw.tradeMinAccountDays, 'Âge du compte Discord', 0, 3650);
    return fields;
  });
}
