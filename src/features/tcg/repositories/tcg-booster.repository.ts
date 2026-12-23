import { isValidObjectId } from 'mongoose';
import TcgBoosterModel, { type TcgBoosterDoc } from '../models/tcg-booster.model';
import TcgCardModel from '../models/tcg-card.model';
import TcgConfigModel from '../models/tcg-config.model';
import TcgSetModel from '../models/tcg-set.model';
import type { TcgBoosterStore, TcgPoolCard } from '../services/tcg-booster-catalog.service';
import { tcgPoolRarities, type TcgBoosterView } from '../tcg.types';
import { TcgCatalogRepository } from './tcg-catalog.repository';

type Stored<T> = T & { _id: unknown; createdAt?: Date; updatedAt?: Date };

const iso = (date: Date | undefined) => (date ?? new Date(0)).toISOString();

const validIds = (ids: readonly string[]) => ids.filter(id => isValidObjectId(id));

async function publishedSetIds(guildId: string, setIds: readonly string[]): Promise<string[]> {
  const sets = await TcgSetModel.find({ guildId, _id: { $in: validIds(setIds) }, status: { $ne: 'draft' } }, { _id: 1 }).lean<{ _id: unknown }[]>();
  return sets.map(set => String(set._id));
}

async function pool(guildId: string, setIds: readonly string[]): Promise<TcgPoolCard[]> {
  const published = await publishedSetIds(guildId, setIds);
  if (published.length === 0) return [];
  const cards = await TcgCardModel.find({ guildId, setId: { $in: published } }, { rarity: 1 }).lean<{ _id: unknown; rarity: TcgPoolCard['rarity'] }[]>();
  return cards.map(card => ({ id: String(card._id), rarity: card.rarity }));
}

function toBooster(doc: Stored<TcgBoosterDoc>, cards: TcgPoolCard[]): TcgBoosterView {
  return {
    id: String(doc._id),
    name: doc.name,
    description: doc.description ?? '',
    icon: doc.icon ?? '',
    accentColor: doc.accentColor,
    kind: doc.kind ?? 'standard',
    status: doc.status ?? 'draft',
    featured: !!doc.featured,
    setIds: [...(doc.setIds ?? [])],
    price: doc.price ?? null,
    sortOrder: doc.sortOrder ?? 0,
    slots: (doc.slots ?? []).map(slot => ({ weights: slot.weights.map(({ rarity, weight }) => ({ rarity, weight })) })),
    poolSize: cards.length,
    poolRarities: tcgPoolRarities(cards),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

async function withPool(guildId: string, doc: Stored<TcgBoosterDoc>): Promise<TcgBoosterView> {
  const cards = await pool(guildId, doc.setIds ?? []);
  return toBooster(doc, cards);
}

export const TcgBoosterRepository: TcgBoosterStore = {
  async list(guildId) {
    const docs = await TcgBoosterModel.find({ guildId }).sort({ sortOrder: 1, createdAt: 1 }).lean<Stored<TcgBoosterDoc>[]>();
    return Promise.all(docs.map(doc => withPool(guildId, doc)));
  },

  async find(guildId, boosterId) {
    if (!isValidObjectId(boosterId)) return null;
    const doc = await TcgBoosterModel.findOne({ _id: boosterId, guildId }).lean<Stored<TcgBoosterDoc>>();
    return doc ? withPool(guildId, doc) : null;
  },

  async create(guildId, fields) {
    const doc = await TcgBoosterModel.create({ guildId, ...fields });
    return withPool(guildId, doc.toObject() as Stored<TcgBoosterDoc>);
  },

  async update(guildId, boosterId, fields) {
    if (!isValidObjectId(boosterId)) return null;
    const doc = await TcgBoosterModel.findOneAndUpdate({ _id: boosterId, guildId }, { $set: fields }, { new: true }).lean<Stored<TcgBoosterDoc>>();
    return doc ? withPool(guildId, doc) : null;
  },

  async remove(guildId, boosterId) {
    if (!isValidObjectId(boosterId)) return false;
    const res = await TcgBoosterModel.deleteOne({ _id: boosterId, guildId, status: 'draft' });
    return res.deletedCount === 1;
  },

  pool,

  async existingSetIds(guildId, setIds) {
    const sets = await TcgSetModel.find({ guildId, _id: { $in: validIds(setIds) } }, { _id: 1 }).lean<{ _id: unknown }[]>();
    return sets.map(set => String(set._id));
  },

  async updateConfig(guildId, patch) {
    const { duplicateFragments, ...fields } = patch;
    const perRarity = Object.fromEntries(Object.entries(duplicateFragments ?? {}).map(([rarity, value]) => [`duplicateFragments.${rarity}`, value]));
    await TcgConfigModel.updateOne({ guildId }, { $set: { ...fields, ...perRarity } }, { upsert: true });
    return TcgCatalogRepository.config(guildId);
  },
};
