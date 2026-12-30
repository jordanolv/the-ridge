import TcgBoosterPurchaseModel, { type TcgBoosterPurchaseDoc } from '../models/tcg-booster-purchase.model';
import TcgShopWeekModel from '../models/tcg-shop-week.model';
import type { TcgPurchaseRecord, TcgPurchaseStore } from '../services/tcg-purchase.service';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

function toRecord(doc: TcgBoosterPurchaseDoc): TcgPurchaseRecord {
  return {
    purchaseId: doc.purchaseId,
    guildId: doc.guildId,
    userId: doc.userId,
    requestId: doc.requestId,
    boosterId: doc.boosterId,
    boosterName: doc.boosterName,
    quantity: doc.quantity,
    unitPrice: doc.unitPrice,
    total: doc.total,
    weekKey: doc.weekKey,
    weeklyLimit: doc.weeklyLimit ?? null,
    state: doc.state,
    failure: doc.failure ?? null,
    createdAt: doc.createdAt,
  };
}

const leaseFree = (now: Date) => ({ $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] });

export const TcgPurchaseRepository: TcgPurchaseStore & {
  boughtThisWeek(guildId: string, userId: string, weekKey: string): Promise<number>;
} = {
  async reserve(purchase) {
    try {
      await TcgBoosterPurchaseModel.create({ ...purchase, state: 'pending' });
      return null;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const existing = await TcgBoosterPurchaseModel.findOne({ guildId: purchase.guildId, userId: purchase.userId, requestId: purchase.requestId }).lean<TcgBoosterPurchaseDoc>();
      if (!existing) throw error;
      return toRecord(existing);
    }
  },

  async find(guildId, userId, requestId) {
    const doc = await TcgBoosterPurchaseModel.findOne({ guildId, userId, requestId }).lean<TcgBoosterPurchaseDoc>();
    return doc ? toRecord(doc) : null;
  },

  async claim(purchaseId, now, leaseUntil) {
    const res = await TcgBoosterPurchaseModel.updateOne({ purchaseId, state: 'pending', ...leaseFree(now) }, { $set: { leaseUntil } });
    return res.modifiedCount === 1;
  },

  async renew(purchaseId, leaseUntil, nextLeaseUntil) {
    const res = await TcgBoosterPurchaseModel.updateOne({ purchaseId, state: 'pending', leaseUntil }, { $set: { leaseUntil: nextLeaseUntil } });
    return res.modifiedCount === 1;
  },

  async complete(purchaseId, leaseUntil) {
    await TcgBoosterPurchaseModel.updateOne({ purchaseId, state: 'pending', leaseUntil }, { $set: { state: 'completed', leaseUntil: null } });
  },

  async fail(purchaseId, leaseUntil, failure) {
    await TcgBoosterPurchaseModel.updateOne({ purchaseId, state: 'pending', leaseUntil }, { $set: { state: 'failed', failure, leaseUntil: null } });
  },

  async stale(before, now, limit) {
    const docs = await TcgBoosterPurchaseModel.find({ state: 'pending', createdAt: { $lt: before }, ...leaseFree(now) })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean<TcgBoosterPurchaseDoc[]>();
    return docs.map(toRecord);
  },

  async boughtThisWeek(guildId, userId, weekKey) {
    const doc = await TcgShopWeekModel.findOne({ guildId, userId, weekKey }, { bought: 1 }).lean<{ bought?: number }>();
    return doc?.bought ?? 0;
  },
};

/** Compteur hebdomadaire rejouable : le reçu est écrit avec l'incrément, et retiré avec lui. */
export const TcgShopWeekRepository = {
  async reserve(purchase: TcgPurchaseRecord, receipt: string): Promise<boolean> {
    const { guildId, userId, weekKey, quantity, weeklyLimit } = purchase;
    if (weeklyLimit === null) return true;
    await TcgShopWeekModel.updateOne({ guildId, userId, weekKey }, { $setOnInsert: { guildId, userId, weekKey } }, { upsert: true }).catch(error => {
      if (!isDuplicateKeyError(error)) throw error;
    });
    const res = await TcgShopWeekModel.updateOne(
      { guildId, userId, weekKey, receipts: { $ne: receipt }, bought: { $lte: weeklyLimit - quantity } },
      { $inc: { bought: quantity }, $push: { receipts: receipt } },
    );
    if (res.matchedCount === 1) return true;
    return (await TcgShopWeekModel.exists({ guildId, userId, weekKey, receipts: receipt })) !== null;
  },

  async release(purchase: TcgPurchaseRecord, receipt: string): Promise<void> {
    const { guildId, userId, weekKey, quantity } = purchase;
    await TcgShopWeekModel.updateOne({ guildId, userId, weekKey, receipts: receipt }, { $inc: { bought: -quantity }, $pull: { receipts: receipt } });
  },
};
