import TcgTradeModel, { type TcgTradeDoc } from '../models/tcg-trade.model';
import { TCG_OPEN_TRADE_STATUSES } from '../tcg.types';
import type { TcgTradeRecord, TcgTradeStore } from '../services/tcg-trade.service';
import { reservedExcept, type TcgTradeRelease } from '../services/tcg-trade.rules';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

const SETTLING = ['accepting', 'failing'];

function toRecord(doc: TcgTradeDoc): TcgTradeRecord {
  return {
    tradeId: doc.tradeId,
    guildId: doc.guildId,
    fromUserId: doc.fromUserId,
    toUserId: doc.toUserId,
    requestId: doc.requestId,
    offered: [...(doc.offered ?? [])],
    requested: [...(doc.requested ?? [])],
    status: doc.status,
    failure: doc.failure ?? null,
    parentTradeId: doc.parentTradeId ?? null,
    createdAt: doc.createdAt,
    expiresAt: doc.expiresAt,
    resolvedAt: doc.resolvedAt ?? null,
    leaseUntil: doc.leaseUntil ?? null,
    weekKey: doc.weekKey ?? null,
  };
}

const records = (docs: TcgTradeDoc[]) => docs.map(toRecord);

export const TcgTradeRepository: TcgTradeStore & {
  recent(guildId: string, limit: number): Promise<TcgTradeRecord[]>;
  pendingIncoming(guildId: string, userId: string, now: Date): Promise<number>;
} = {
  async insert(trade) {
    try {
      const doc = await TcgTradeModel.create({ ...trade, resolvedAt: trade.status === 'pending' ? null : trade.createdAt });
      return { trade: toRecord(doc.toObject()), created: true };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const existing = await TcgTradeModel.findOne({ guildId: trade.guildId, fromUserId: trade.fromUserId, requestId: trade.requestId }).lean<TcgTradeDoc>();
      if (!existing) throw error;
      return { trade: toRecord(existing), created: false };
    }
  },

  async find(guildId, tradeId) {
    const doc = await TcgTradeModel.findOne({ guildId, tradeId }).lean<TcgTradeDoc>();
    return doc ? toRecord(doc) : null;
  },

  async openOffers(guildId, userId) {
    return records(
      await TcgTradeModel.find({ guildId, fromUserId: userId, status: { $in: TCG_OPEN_TRADE_STATUSES } })
        .sort({ createdAt: 1, tradeId: 1 })
        .lean<TcgTradeDoc[]>(),
    );
  },

  async pendingIncoming(guildId, userId, now) {
    return TcgTradeModel.countDocuments({ guildId, toUserId: userId, status: 'pending', expiresAt: { $gt: now } });
  },

  async blockedSince(guildId, fromUserId, toUserId, since) {
    return (await TcgTradeModel.exists({ guildId, fromUserId, status: 'blocked', createdAt: { $gt: since }, toUserId })) !== null;
  },

  async involving(guildId, userId, limit) {
    return records(
      await TcgTradeModel.find({ guildId, status: { $ne: 'blocked' }, $or: [{ fromUserId: userId }, { toUserId: userId }] })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean<TcgTradeDoc[]>(),
    );
  },

  async transition(guildId, tradeId, from, patch, lease) {
    const filter = { guildId, tradeId, status: { $in: from }, ...(lease ? { leaseUntil: lease } : {}) };
    const doc = await TcgTradeModel.findOneAndUpdate(filter, { $set: patch }, { new: true }).lean<TcgTradeDoc>();
    return doc ? toRecord(doc) : null;
  },

  async renew(tradeId, leaseUntil, nextLeaseUntil) {
    const res = await TcgTradeModel.updateOne({ tradeId, status: { $in: SETTLING }, leaseUntil }, { $set: { leaseUntil: nextLeaseUntil } });
    return res.modifiedCount === 1;
  },

  async completedThisWeek(guildId, userId, weekKey) {
    return TcgTradeModel.countDocuments({ guildId, status: 'completed', weekKey, $or: [{ fromUserId: userId }, { toUserId: userId }] });
  },

  async completedIdsThisWeek(guildId, userId, weekKey) {
    const docs = await TcgTradeModel.find({ guildId, status: 'completed', weekKey, $or: [{ fromUserId: userId }, { toUserId: userId }] }, { tradeId: 1 }).lean();
    return docs.map(doc => doc.tradeId);
  },

  async expireDue(now) {
    const due = await TcgTradeModel.find({ status: 'pending', expiresAt: { $lte: now } }).lean<TcgTradeDoc[]>();
    if (due.length === 0) return [];
    await TcgTradeModel.updateMany({ tradeId: { $in: due.map(trade => trade.tradeId) }, status: 'pending' }, { $set: { status: 'expired', resolvedAt: now } });
    return records(due);
  },

  async stale(now) {
    return records(await TcgTradeModel.find({ status: { $in: SETTLING }, leaseUntil: { $lt: now } }).limit(50).lean<TcgTradeDoc[]>());
  },

  async reclaim(tradeId, now, leaseUntil) {
    const doc = await TcgTradeModel.findOneAndUpdate({ tradeId, status: { $in: SETTLING }, leaseUntil: { $lt: now } }, { $set: { leaseUntil } }, { new: true }).lean<TcgTradeDoc>();
    return doc ? toRecord(doc) : null;
  },

  async recent(guildId, limit) {
    return records(await TcgTradeModel.find({ guildId }).sort({ createdAt: -1 }).limit(limit).lean<TcgTradeDoc[]>());
  },
};

export const tcgReservedCards = async (guildId: string, userId: string, release: TcgTradeRelease | null = null) =>
  reservedExcept(await TcgTradeRepository.openOffers(guildId, userId), release);
