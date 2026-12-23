import { isValidObjectId } from 'mongoose';
import TcgCardModel, { type TcgCardDoc } from '../models/tcg-card.model';
import TcgConfigModel, { TCG_CONFIG_DEFAULTS, type TcgConfigDoc } from '../models/tcg-config.model';
import TcgSetModel, { type TcgSetDoc } from '../models/tcg-set.model';
import { TcgDuplicateError, type TcgCatalogStore } from '../services/tcg-catalog.service';
import type { TcgOverlayFields } from '../services/tcg-catalog.rules';
import { defaultFullArt, TCG_DEFAULT_DUPLICATE_FRAGMENTS, TCG_DEFAULT_FOCUS_Y, tcgAssetUrl, type TcgCardView, type TcgConfigView, type TcgOverlaySlot, type TcgSetView } from '../tcg.types';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

type Stored<T> = T & { _id: unknown; createdAt?: Date; updatedAt?: Date };

const iso = (date: Date | undefined) => (date ?? new Date(0)).toISOString();

async function unique<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new TcgDuplicateError();
    throw error;
  }
}

const toSlots = (slots: TcgOverlaySlot[] | undefined): TcgOverlaySlot[] =>
  (slots ?? []).map(({ rarity, mode, assetId, hideText }) => ({ rarity, mode, assetId, hideText: !!hideText }));

function toConfig(doc: Partial<TcgConfigDoc> | null): TcgConfigView {
  return {
    enabled: doc?.enabled ?? TCG_CONFIG_DEFAULTS.enabled,
    transitionDoneAt: doc?.transitionDoneAt ? doc.transitionDoneAt.toISOString() : null,
    boosterPrice: doc?.boosterPrice ?? TCG_CONFIG_DEFAULTS.boosterPrice,
    cardsPerBooster: doc?.cardsPerBooster ?? TCG_CONFIG_DEFAULTS.cardsPerBooster,
    shopWeeklyLimit: doc?.shopWeeklyLimit ?? TCG_CONFIG_DEFAULTS.shopWeeklyLimit,
    weeklyTradeLimit: doc?.weeklyTradeLimit ?? TCG_CONFIG_DEFAULTS.weeklyTradeLimit,
    fragmentsPerBooster: doc?.fragmentsPerBooster ?? TCG_CONFIG_DEFAULTS.fragmentsPerBooster,
    weeklyFreeBoosters: doc?.weeklyFreeBoosters ?? TCG_CONFIG_DEFAULTS.weeklyFreeBoosters,
    voiceFragmentsPerHour: doc?.voiceFragmentsPerHour ?? TCG_CONFIG_DEFAULTS.voiceFragmentsPerHour,
    gameBoosterChance: doc?.gameBoosterChance ?? TCG_CONFIG_DEFAULTS.gameBoosterChance,
    duplicateFragments: { ...TCG_DEFAULT_DUPLICATE_FRAGMENTS, ...(doc?.duplicateFragments ?? {}) },
    tradeRarityTolerance: doc?.tradeRarityTolerance ?? TCG_CONFIG_DEFAULTS.tradeRarityTolerance,
    tradeMinServerDays: doc?.tradeMinServerDays ?? TCG_CONFIG_DEFAULTS.tradeMinServerDays,
    tradeMinAccountDays: doc?.tradeMinAccountDays ?? TCG_CONFIG_DEFAULTS.tradeMinAccountDays,
    overlays: toSlots(doc?.overlays),
  };
}

function toSet(doc: Stored<TcgSetDoc>, { cardCount, printedTotal }: TcgSetCounts = NO_CARDS): TcgSetView {
  return {
    id: String(doc._id),
    code: doc.code,
    name: doc.name,
    description: doc.description ?? '',
    icon: doc.icon ?? '',
    accentColor: doc.accentColor,
    boosterPrice: doc.boosterPrice ?? null,
    status: doc.status,
    sortOrder: doc.sortOrder ?? 0,
    overlays: toSlots(doc.overlays),
    cardCount,
    printedTotal,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

function toCard(doc: Stored<TcgCardDoc>): TcgCardView {
  return {
    id: String(doc._id),
    setId: doc.setId,
    number: doc.number,
    title: doc.title,
    subtitle: doc.subtitle ?? null,
    categoryLabel: doc.categoryLabel,
    rarity: doc.rarity,
    fullArt: doc.fullArt ?? defaultFullArt(doc.rarity),
    flavorText: doc.flavorText ?? '',
    quote: doc.quote ?? null,
    accentColor: doc.accentColor ?? null,
    artistCredit: doc.artistCredit ?? null,
    imageAssetId: doc.imageAssetId ?? null,
    imageUrl: doc.imageAssetId ? tcgAssetUrl(doc.imageAssetId) : null,
    imageFocusY: doc.imageFocusY ?? TCG_DEFAULT_FOCUS_Y,
    customOverlayAssetId: doc.customOverlayAssetId ?? null,
    customOverlayHidesText: !!doc.customOverlayHidesText,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

interface TcgSetCounts {
  cardCount: number;
  printedTotal: number;
}

const NO_CARDS: TcgSetCounts = { cardCount: 0, printedTotal: 0 };

async function cardCounts(guildId: string, setIds: string[]): Promise<Map<string, TcgSetCounts>> {
  const rows = await TcgCardModel.aggregate<{ _id: string; count: number; printed: number }>([
    { $match: { guildId, setId: { $in: setIds } } },
    { $group: { _id: '$setId', count: { $sum: 1 }, printed: { $sum: { $cond: [{ $eq: ['$rarity', 'secret'] }, 0, 1] } } } },
  ]);
  return new Map(rows.map(row => [row._id, { cardCount: row.count, printedTotal: row.printed }]));
}

async function findSet(guildId: string, setId: string): Promise<TcgSetView | null> {
  if (!isValidObjectId(setId)) return null;
  const doc = await TcgSetModel.findOne({ _id: setId, guildId }).lean<Stored<TcgSetDoc>>();
  if (!doc) return null;
  return toSet(doc, (await cardCounts(guildId, [setId])).get(setId));
}

export const TcgCatalogRepository: TcgCatalogStore & {
  markEnabled(guildId: string, at: Date): Promise<void>;
  markStarted(guildId: string, at: Date): Promise<void>;
  peakHuntersRetired(guildId: string): Promise<boolean>;
  playable(guildId: string): Promise<{ activeSets: number; playableCards: number }>;
  cardsByIds(guildId: string, cardIds: readonly string[]): Promise<TcgCardView[]>;
  upgradeStepOneDefaults(): Promise<void>;
} = {
  async cardsByIds(guildId, cardIds) {
    const ids = [...new Set(cardIds)].filter(id => isValidObjectId(id));
    if (ids.length === 0) return [];
    const docs = await TcgCardModel.find({ guildId, _id: { $in: ids } }).lean<Stored<TcgCardDoc>[]>();
    return docs.map(toCard);
  },

  /** Les réglages créés à l'étape 1 portent les anciens défauts (15 pour 3 cartes) écrits par Mongoose. */
  async upgradeStepOneDefaults() {
    await TcgConfigModel.updateMany(
      { boosterPrice: 15, cardsPerBooster: 3 },
      { $set: { boosterPrice: TCG_CONFIG_DEFAULTS.boosterPrice, cardsPerBooster: TCG_CONFIG_DEFAULTS.cardsPerBooster } },
    );
  },

  async config(guildId) {
    return toConfig(await TcgConfigModel.findOne({ guildId }).lean<TcgConfigDoc>());
  },

  async markEnabled(guildId, at) {
    await TcgConfigModel.updateOne({ guildId }, { $set: { enabled: true, transitionDoneAt: at } }, { upsert: true });
  },

  async markStarted(guildId, at) {
    await TcgConfigModel.updateOne({ guildId }, [{ $set: { guildId, transitionStartedAt: { $ifNull: ['$transitionStartedAt', at] } } }], { upsert: true });
  },

  async peakHuntersRetired(guildId) {
    const doc = await TcgConfigModel.findOne({ guildId }, { enabled: 1, transitionStartedAt: 1 }).lean<Pick<TcgConfigDoc, 'enabled' | 'transitionStartedAt'>>();
    return Boolean(doc?.enabled || doc?.transitionStartedAt);
  },

  async playable(guildId) {
    const active = await TcgSetModel.find({ guildId, status: 'active' }, { _id: 1 }).lean<{ _id: unknown }[]>();
    const counts = await cardCounts(guildId, active.map(set => String(set._id)));
    const withCards = [...counts.values()].filter(({ cardCount }) => cardCount > 0);
    return { activeSets: withCards.length, playableCards: withCards.reduce((total, { cardCount }) => total + cardCount, 0) };
  },

  async listSets(guildId) {
    const docs = await TcgSetModel.find({ guildId }).sort({ sortOrder: 1, createdAt: 1 }).lean<Stored<TcgSetDoc>[]>();
    const counts = await cardCounts(guildId, docs.map(doc => String(doc._id)));
    return docs.map(doc => toSet(doc, counts.get(String(doc._id))));
  },

  findSet,

  async createSet(guildId, fields) {
    const doc = await unique(() => TcgSetModel.create({ guildId, ...fields }));
    return toSet(doc.toObject() as Stored<TcgSetDoc>);
  },

  async updateSet(guildId, setId, fields) {
    if (!isValidObjectId(setId)) return null;
    const updated = await unique(() => TcgSetModel.updateOne({ _id: setId, guildId }, { $set: fields }));
    return updated.matchedCount ? findSet(guildId, setId) : null;
  },

  async listCards(guildId, setId) {
    const docs = await TcgCardModel.find({ guildId, setId }).sort({ number: 1 }).lean<Stored<TcgCardDoc>[]>();
    return docs.map(toCard);
  },

  async findCard(guildId, cardId) {
    if (!isValidObjectId(cardId)) return null;
    const doc = await TcgCardModel.findOne({ _id: cardId, guildId }).lean<Stored<TcgCardDoc>>();
    return doc ? toCard(doc) : null;
  },

  async createCard(guildId, setId, fields) {
    const doc = await unique(() => TcgCardModel.create({ guildId, setId, ...fields }));
    return toCard(doc.toObject() as Stored<TcgCardDoc>);
  },

  async updateCard(guildId, cardId, fields) {
    if (!isValidObjectId(cardId)) return null;
    const doc = await unique(() =>
      TcgCardModel.findOneAndUpdate({ _id: cardId, guildId }, { $set: fields }, { new: true }).lean<Stored<TcgCardDoc>>(),
    );
    return doc ? toCard(doc) : null;
  },

  async deleteCard(guildId, cardId) {
    if (!isValidObjectId(cardId)) return false;
    return (await TcgCardModel.deleteOne({ _id: cardId, guildId })).deletedCount === 1;
  },

  async saveOverlay(guildId, fields) {
    return fields.scope === 'global' ? replaceSlot(TcgConfigModel, { guildId }, fields, true) : replaceSlot(TcgSetModel, setFilter(guildId, fields.scope.setId), fields, false);
  },

  async assetReferences(guildId, assetId) {
    const slot = { overlays: { $elemMatch: { assetId } } };
    const counts = await Promise.all([
      TcgCardModel.countDocuments({ guildId, $or: [{ imageAssetId: assetId }, { customOverlayAssetId: assetId }] }),
      TcgSetModel.countDocuments({ guildId, ...slot }),
      TcgConfigModel.countDocuments({ guildId, ...slot }),
    ]);
    return counts.reduce((total, count) => total + count, 0);
  },
};

function setFilter(guildId: string, setId: string): Record<string, unknown> | null {
  return isValidObjectId(setId) ? { _id: setId, guildId } : null;
}

type OverlayOwner = typeof TcgConfigModel | typeof TcgSetModel;

async function replaceSlot(
  model: OverlayOwner,
  filter: Record<string, unknown> | null,
  { rarity, mode, assetId, hideText }: TcgOverlayFields,
  upsert: boolean,
): Promise<{ previousAssetId: string | null } | false> {
  if (!filter) return false;
  const others = {
    $filter: {
      input: { $ifNull: ['$overlays', []] },
      as: 'slot',
      cond: { $not: [{ $and: [{ $eq: ['$$slot.rarity', rarity] }, { $eq: ['$$slot.mode', mode] }] }] },
    },
  };
  const previous = await (model as typeof TcgConfigModel).findOneAndUpdate(
    filter,
    [{ $set: { overlays: { $concatArrays: [others, assetId ? [{ rarity, mode, assetId, hideText }] : []] } } }],
    { upsert, new: false, projection: { overlays: 1 } },
  ).lean<{ overlays?: TcgOverlaySlot[] }>();
  if (!previous && !upsert) return false;
  return { previousAssetId: previous?.overlays?.find(slot => slot.rarity === rarity && slot.mode === mode)?.assetId ?? null };
}
