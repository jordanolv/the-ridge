import type { PipelineStage } from 'mongoose';
import UserMountainsModel, { IUserMountainsDoc, type ExpeditionLaunchReceipt, type PackOpeningReceipt } from '../models/user-mountains.model';
import type { MountainRarity, ExpeditionTier } from '../types/peak-hunters.types';
import { FRAGMENTS_PER_EXPEDITION } from '../constants/peak-hunters.constants';
import { commitPackOpeningWith, type CommitPackResult, type RolledPackCard } from '../services/pack-commit';
import { commitExpeditionWith, type CommitExpeditionResult, type RolledExpeditionCard } from '../services/expedition-commit';
import { convertStocksOnceWith, STOCK_FIELDS, type StockConversion, type StockCounts } from '../services/stock-conversion';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

export interface MemberStockRow extends StockCounts {
  userId: string;
  mountains: number;
  converted: StockConversion | null;
}

export interface UnlockedMountainEntry {
  mountainId: string;
  unlockedAt: Date;
  rarity: MountainRarity;
}

const STOCK_SNAPSHOT_FIELDS = {
  'unlockedMountains.mountainId': 1,
  sentierTickets: 1,
  falaiseTickets: 1,
  sommetTickets: 1,
  sentierPacks: 1,
  falaisePacks: 1,
  sommetPacks: 1,
  fragments: 1,
} as const;

export class UserMountainsRepository {
  static async getByUserId(userId: string): Promise<IUserMountainsDoc | null> {
    return UserMountainsModel.findOne({ userId });
  }

  /** Stocks et montagnes possédées, sans les reçus d'ouvertures et de cadeaux qui grossissent à chaque pack. */
  static async stockSnapshot(userId: string) {
    return UserMountainsModel.findOne({ userId }, STOCK_SNAPSHOT_FIELDS).lean();
  }

  static async getOrCreate(userId: string): Promise<IUserMountainsDoc> {
    let doc = await this.getByUserId(userId);
    if (!doc) {
      doc = new UserMountainsModel({ userId, unlockedMountains: [], sentierTickets: 0, falaiseTickets: 0, sommetTickets: 0, fragments: 0 });
      await doc.save();
    }
    doc.falaiseTickets ??= 0;
    doc.sommetTickets ??= 0;
    doc.sentierPacks ??= 0;
    doc.falaisePacks ??= 0;
    doc.sommetPacks ??= 0;
    doc.fragments ??= 0;
    return doc;
  }

  /** Packs non ouverts du tier donné. */
  static packsOf(doc: IUserMountainsDoc, tier: ExpeditionTier): number {
    if (tier === 'falaise') return doc.falaisePacks ?? 0;
    if (tier === 'sommet') return doc.sommetPacks ?? 0;
    return doc.sentierPacks ?? 0;
  }

  static async addPacks(userId: string, tier: ExpeditionTier, amount: number): Promise<void> {
    await this.getOrCreate(userId);
    await UserMountainsModel.updateOne({ userId }, { $inc: { [`${tier}Packs`]: amount } });
  }

  /**
   * Décrément conditionnel : la condition est dans le filtre, donc deux clics
   * simultanés ne peuvent pas consommer le même pack.
   */
  static async spendPack(userId: string, tier: ExpeditionTier): Promise<boolean> {
    const res = await UserMountainsModel.updateOne(
      { userId, [`${tier}Packs`]: { $gte: 1 } },
      { $inc: { [`${tier}Packs`]: -1 } },
    );
    return res.modifiedCount === 1;
  }

  /** Débit du pack, déblocage, fragments, bonus et reçu dans une seule écriture atomique sur `user_mountains`. */
  static async commitPackOpening(
    userId: string,
    tier: ExpeditionTier,
    rolled: RolledPackCard[],
    idempotency: { openingId: string; requestId: string } | null = null,
  ): Promise<CommitPackResult> {
    return commitPackOpeningWith(
      {
        findUser: id => UserMountainsModel.findOne({ userId: id }).lean(),
        updateUser: async (filter, update) => {
          const res = await UserMountainsModel.updateOne(filter, update);
          return res.modifiedCount === 1;
        },
      },
      { userId, tier, rolled, idempotency },
    );
  }

  static async findPackOpeningReceipt(userId: string, requestId: string): Promise<PackOpeningReceipt | null> {
    const doc = await UserMountainsModel.findOne(
      { userId, 'packOpenings.requestId': requestId },
      { packOpenings: { $elemMatch: { requestId } } },
    ).lean();
    const entry = doc?.packOpenings?.[0];
    if (!entry) return null;
    return {
      openingId: entry.openingId,
      requestId: entry.requestId,
      tier: entry.tier,
      cards: entry.cards.map(({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({
        mountainId,
        rarity,
        isDuplicate,
        fragmentsGained,
        expeditionsAwarded,
      })),
      openedAt: new Date(entry.openedAt),
    };
  }

  static async isUnlocked(userId: string, mountainId: string): Promise<boolean> {
    const doc = await this.getByUserId(userId);
    return doc?.unlockedMountains.some(m => m.mountainId === mountainId) ?? false;
  }

  /**
   * Débloque une montagne.
   * Retourne null si déjà débloquée (doublon → fragments à gérer côté appelant).
   */
  static async unlock(
    userId: string,
    mountainId: string,
    rarity: MountainRarity,
  ): Promise<{ totalUnlocked: number } | null> {
    const doc = await this.getOrCreate(userId);

    if (doc.unlockedMountains.some(m => m.mountainId === mountainId)) {
      return null;
    }

    doc.unlockedMountains.push({ mountainId, unlockedAt: new Date(), rarity });
    await doc.save();

    return { totalUnlocked: doc.unlockedMountains.length };
  }

  /** `true` si la montagne vient d'entrer dans la collection ; un rejeu ou un doublon ne pousse rien. */
  static async unlockOnce(userId: string, mountainId: string, rarity: MountainRarity, at: Date): Promise<boolean> {
    await UserMountainsModel.updateOne({ userId }, { $setOnInsert: { userId } }, { upsert: true }).catch(error => {
      if (!isDuplicateKeyError(error)) throw error;
    });
    const res = await UserMountainsModel.updateOne(
      { userId, 'unlockedMountains.mountainId': { $ne: mountainId } },
      { $push: { unlockedMountains: { mountainId, unlockedAt: at, rarity } } },
    );
    return res.modifiedCount === 1;
  }

  /**
   * Ajoute des fragments. Quand un palier de {@link FRAGMENTS_PER_EXPEDITION} est atteint,
   * retourne le nombre d'expéditions à créditer via `awardExpeditions` (roll de tier côté appelant).
   */
  static async addFragments(userId: string, amount: number): Promise<{ newFragments: number; expeditionsToAward: number }> {
    const doc = await this.getOrCreate(userId);

    doc.fragments += amount;
    const expeditionsToAward = Math.floor(doc.fragments / FRAGMENTS_PER_EXPEDITION);
    if (expeditionsToAward > 0) {
      doc.fragments = doc.fragments % FRAGMENTS_PER_EXPEDITION;
    }
    doc.markModified('fragments');
    await doc.save();

    return { newFragments: doc.fragments, expeditionsToAward };
  }

  /** Ajoute des expéditions directement (Sentier par défaut). */
  static async addExpeditions(userId: string, amount: number, tier: ExpeditionTier = 'sentier'): Promise<void> {
    await this.getOrCreate(userId);
    await UserMountainsModel.updateOne({ userId }, { $inc: { [`${tier}Tickets`]: amount } });
  }

  /** Idempotent : le reçu et les crédits partent dans une seule écriture, un rejeu ne verse rien de plus. */
  static async creditGift(userId: string, receipt: string, packs: Partial<Record<ExpeditionTier, number>>, tickets: Partial<Record<ExpeditionTier, number>>): Promise<void> {
    await this.getOrCreate(userId);
    const inc: Record<string, number> = {};
    for (const [tier, amount] of Object.entries(packs)) if (amount) inc[`${tier}Packs`] = amount;
    for (const [tier, amount] of Object.entries(tickets)) if (amount) inc[`${tier}Tickets`] = amount;
    await UserMountainsModel.updateOne({ userId, giftReceipts: { $ne: receipt } }, { $inc: inc, $push: { giftReceipts: receipt } });
  }

  static async hasGiftReceipt(userId: string, receipt: string): Promise<boolean> {
    return (await UserMountainsModel.exists({ userId, giftReceipts: receipt })) !== null;
  }

  static async addExpeditionsToAll(amount: number, tier: ExpeditionTier = 'sentier'): Promise<number> {
    const field = tier === 'falaise' ? 'falaiseTickets' : tier === 'sommet' ? 'sommetTickets' : 'sentierTickets';
    const result = await UserMountainsModel.updateMany({}, { $inc: { [field]: amount } });
    return result.modifiedCount;
  }

  /** Débit du ticket, déblocage, fragments, bonus et reçu dans une seule écriture atomique sur `user_mountains`. */
  static async commitExpedition(
    userId: string,
    tier: ExpeditionTier,
    count: number,
    rolled: RolledExpeditionCard[],
    requestId: string | null = null,
  ): Promise<CommitExpeditionResult> {
    return commitExpeditionWith(
      {
        findUser: id => UserMountainsModel.findOne({ userId: id }).lean(),
        updateUser: async (filter, update) => {
          const res = await UserMountainsModel.updateOne(filter, update);
          return res.modifiedCount === 1;
        },
      },
      { userId, tier, count, rolled, requestId },
    );
  }

  static async findExpeditionReceipt(userId: string, requestId: string): Promise<ExpeditionLaunchReceipt | null> {
    const doc = await UserMountainsModel.findOne(
      { userId, 'expeditionLaunches.requestId': requestId },
      { expeditionLaunches: { $elemMatch: { requestId } } },
    ).lean();
    const entry = doc?.expeditionLaunches?.[0];
    if (!entry) return null;
    return {
      requestId: entry.requestId,
      tier: entry.tier,
      cards: entry.cards.map(({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({
        mountainId,
        rarity,
        isDuplicate,
        fragmentsGained,
        expeditionsAwarded,
      })),
      launchedAt: new Date(entry.launchedAt),
    };
  }

  /**
   * Consomme 1 expédition atomiquement.
   * Retourne false si pas assez d'expéditions.
   */
  static async spendExpedition(userId: string, tier: ExpeditionTier = 'sentier'): Promise<boolean> {
    return this.spendExpeditions(userId, 1, tier);
  }

  /**
   * Consomme N expéditions atomiquement via filtre conditionnel `updateOne`.
   * Retourne false si pas assez d'expéditions.
   */
  static async spendExpeditions(userId: string, amount: number, tier: ExpeditionTier = 'sentier'): Promise<boolean> {
    if (!Number.isInteger(amount) || amount < 1) return false;
    const ticketField = `${tier}Tickets`;
    const openedField = `${tier}Opened`;
    const res = await UserMountainsModel.updateOne(
      { userId, [ticketField]: { $gte: amount } },
      { $inc: { [ticketField]: -amount, [openedField]: amount } },
    );
    return res.modifiedCount === 1;
  }

  /** Transfère une montagne d'un user à un autre (pour les échanges). */
  static async transferMountain(
    fromUserId: string,
    toUserId: string,
    mountainId: string,
  ): Promise<boolean> {
    const fromDoc = await this.getByUserId(fromUserId);
    if (!fromDoc) return false;

    const idx = fromDoc.unlockedMountains.findIndex(m => m.mountainId === mountainId);
    if (idx === -1) return false;

    const [entry] = fromDoc.unlockedMountains.splice(idx, 1);
    fromDoc.markModified('unlockedMountains');
    await fromDoc.save();

    const toDoc = await this.getOrCreate(toUserId);
    if (!toDoc.unlockedMountains.some(m => m.mountainId === mountainId)) {
      toDoc.unlockedMountains.push(entry);
      await toDoc.save();
    }

    return true;
  }

  static async getUnlocked(userId: string): Promise<UnlockedMountainEntry[]> {
    const doc = await this.getByUserId(userId);
    return (doc?.unlockedMountains ?? []).map(m => ({
      mountainId: m.mountainId,
      unlockedAt: m.unlockedAt,
      rarity: (m.rarity as MountainRarity) ?? 'common',
    }));
  }

  /** Taille de chaque collection non vide, de la plus grande à la plus petite. */
  static async collectionSizes(): Promise<{ userId: string; total: number }[]> {
    return UserMountainsModel.aggregate([
      { $project: { _id: 0, userId: 1, total: { $size: { $ifNull: ['$unlockedMountains', []] } } } },
      { $match: { total: { $gt: 0 } } },
      { $sort: { total: -1, userId: 1 } },
    ]);
  }

  static async collectionRankingPage(
    requestedPage: number,
    pageSize: number,
    requesterId?: string,
  ): Promise<{
    totalEntries: number;
    page: number;
    entries: { userId: string; total: number; byRarity: Record<MountainRarity, number> }[];
    requesterStanding: { rank: number; total: number; neighborTotal: number | null } | null;
  }> {
    const safePageSize = Math.max(1, Math.floor(pageSize));
    const hasMountains = { 'unlockedMountains.0': { $exists: true } };
    const [totalCount, requesterRows] = await Promise.all([
      UserMountainsModel.countDocuments(hasMountains),
      requesterId
        ? UserMountainsModel.aggregate<{ total: number }>([
            { $match: { userId: requesterId } },
            { $project: { _id: 0, total: { $size: { $ifNull: ['$unlockedMountains', []] } } } },
          ])
        : Promise.resolve([]),
    ]);

    if (totalCount === 0) {
      return { totalEntries: 0, page: 1, entries: [], requesterStanding: null };
    }

    const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
    const currentPage = Number.isFinite(requestedPage)
      ? Math.min(Math.max(1, Math.floor(requestedPage)), totalPages)
      : 1;
    const start = (currentPage - 1) * safePageSize;
    const myTotal = requesterRows[0]?.total ?? 0;

    interface FacetResult {
      total: { count: number }[];
      page: { userId: string; total: number }[];
      ahead?: { count: number }[];
      prev?: { total: number }[];
      second?: { total: number }[];
    }

    const facet: Record<string, PipelineStage.FacetPipelineStage[]> = {
      total: [{ $count: 'count' }],
      page: [{ $skip: start }, { $limit: safePageSize }],
    };

    if (requesterId && myTotal > 0) {
      const aheadMatch = { $or: [{ total: { $gt: myTotal } }, { total: myTotal, userId: { $lt: requesterId } }] };
      facet.ahead = [{ $match: aheadMatch }, { $count: 'count' }];
      facet.prev = [{ $match: aheadMatch }, { $sort: { total: 1, userId: -1 } }, { $limit: 1 }, { $project: { _id: 0, total: 1 } }];
      if (currentPage > 1) {
        facet.second = [{ $skip: 1 }, { $limit: 1 }, { $project: { _id: 0, total: 1 } }];
      }
    }

    const basePipeline: PipelineStage[] = [
      { $match: hasMountains },
      { $project: { _id: 0, userId: 1, total: { $size: { $ifNull: ['$unlockedMountains', []] } } } },
      { $match: { total: { $gt: 0 } } },
      { $sort: { total: -1, userId: 1 } },
    ];

    const [result] = await UserMountainsModel.aggregate<FacetResult>([...basePipeline, { $facet: facet }]);
    const actualTotal = result?.total[0]?.count ?? 0;
    if (actualTotal === 0) {
      return { totalEntries: 0, page: 1, entries: [], requesterStanding: null };
    }

    let effectivePage = currentPage;
    let pageRows = result?.page ?? [];
    if (pageRows.length === 0 && start >= actualTotal) {
      effectivePage = Math.max(1, Math.ceil(actualTotal / safePageSize));
      const clampedStart = (effectivePage - 1) * safePageSize;
      pageRows = await UserMountainsModel.aggregate<{ userId: string; total: number }>([
        ...basePipeline,
        { $skip: clampedStart },
        { $limit: safePageSize },
      ]);
    }

    const pageUserIds = pageRows.map(row => row.userId);
    const rarityDocs = pageUserIds.length > 0
      ? await UserMountainsModel.find(
          { userId: { $in: pageUserIds } },
          { _id: 0, userId: 1, 'unlockedMountains.rarity': 1 },
        ).lean()
      : [];

    const rarityByUser = new Map<string, Record<MountainRarity, number>>();
    for (const doc of rarityDocs) {
      const byRarity: Record<MountainRarity, number> = { legendary: 0, epic: 0, rare: 0, common: 0 };
      for (const mountain of doc.unlockedMountains ?? []) {
        const rarity = (mountain.rarity as MountainRarity | undefined) ?? 'common';
        if (rarity in byRarity) byRarity[rarity] += 1;
      }
      rarityByUser.set(doc.userId, byRarity);
    }

    const entries = pageRows.map(row => ({
      userId: row.userId,
      total: row.total,
      byRarity: rarityByUser.get(row.userId) ?? { legendary: 0, epic: 0, rare: 0, common: 0 },
    }));

    let requesterStanding: { rank: number; total: number; neighborTotal: number | null } | null = null;
    if (requesterId && myTotal > 0) {
      const rank = (result?.ahead?.[0]?.count ?? 0) + 1;
      const neighborTotal = rank === 1
        ? (effectivePage === 1 ? (entries[1]?.total ?? null) : (result?.second?.[0]?.total ?? null))
        : (result?.prev?.[0]?.total ?? null);
      requesterStanding = { rank, total: myTotal, neighborTotal };
    }

    return { totalEntries: actualTotal, page: effectivePage, entries, requesterStanding };
  }

  /** Membres concernés par une conversion : un stock non nul, au moins une montagne, ou déjà convertis avec ce reçu. */
  static async conversionCandidates(receipt: string): Promise<MemberStockRow[]> {
    const counts = Object.fromEntries(STOCK_FIELDS.map(field => [field, { $max: [0, { $ifNull: [`$${field}`, 0] }] }]));
    return UserMountainsModel.aggregate([
      {
        $match: {
          $or: [
            ...STOCK_FIELDS.map(field => ({ [field]: { $gt: 0 } })),
            { 'unlockedMountains.0': { $exists: true } },
            { 'stockConversions.receipt': receipt },
          ],
        },
      },
      {
        $project: {
          _id: 0,
          userId: 1,
          ...counts,
          mountains: { $size: { $ifNull: ['$unlockedMountains', []] } },
          converted: {
            $ifNull: [
              { $arrayElemAt: [{ $filter: { input: { $ifNull: ['$stockConversions', []] }, as: 'c', cond: { $eq: ['$$c.receipt', receipt] } } }, 0] },
              null,
            ],
          },
        },
      },
      { $sort: { userId: 1 } },
    ]);
  }

  static async convertStocksOnce(userId: string, receipt: string, now = new Date()): Promise<StockConversion | null> {
    return convertStocksOnceWith(
      {
        find: id => UserMountainsModel.findOne({ userId: id }, { unlockedMountains: 1, stockConversions: 1, ...Object.fromEntries(STOCK_FIELDS.map(f => [f, 1])) }).lean(),
        compareAndDrain: async (id, stored, conversion) => {
          const unchanged = Object.fromEntries(STOCK_FIELDS.map(field => [field, stored[field] ?? null]));
          const zeroed = Object.fromEntries(STOCK_FIELDS.map(field => [field, 0]));
          const result = await UserMountainsModel.updateOne(
            { userId: id, 'stockConversions.receipt': { $ne: receipt }, ...unchanged },
            { $set: zeroed, $push: { stockConversions: conversion } },
          );
          return result.modifiedCount === 1;
        },
      },
      userId,
      receipt,
      now,
    );
  }
}
