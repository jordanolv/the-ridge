import TcgTradeQuotaModel from '../models/tcg-trade-quota.model';
import type { TcgTradeQuota } from '../services/tcg-trade.service';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

async function seed(guildId: string, userId: string, weekKey: string, completed: readonly string[]): Promise<void> {
  const write = () =>
    TcgTradeQuotaModel.updateOne(
      { guildId, userId, weekKey },
      { $setOnInsert: { createdAt: new Date() }, $addToSet: { tradeIds: { $each: [...completed] } } },
      { upsert: true },
    );
  try {
    await write();
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    await write();
  }
}

export const TcgTradeQuotaRepository: TcgTradeQuota = {
  async reserve(guildId, userId, weekKey, tradeId, limit, completed, at) {
    await seed(guildId, userId, weekKey, completed);
    const taken = await TcgTradeQuotaModel.updateOne(
      { guildId, userId, weekKey, $or: [{ tradeIds: tradeId }, { [`tradeIds.${limit - 1}`]: { $exists: false } }] },
      { $addToSet: { tradeIds: tradeId }, $set: { [`reservedAt.${tradeId}`]: at } },
    );
    return taken.matchedCount === 1;
  },

  async release(guildId, userId, weekKey, tradeId) {
    await TcgTradeQuotaModel.updateOne({ guildId, userId, weekKey }, { $pull: { tradeIds: tradeId }, $unset: { [`reservedAt.${tradeId}`]: '' } });
  },

  async holders(guildId, userId, weekKey) {
    const doc = await TcgTradeQuotaModel.findOne({ guildId, userId, weekKey }, { tradeIds: 1, reservedAt: 1 }).lean();
    const reservedAt = (doc?.reservedAt ?? {}) as unknown as Record<string, Date>;
    return (doc?.tradeIds ?? []).map(tradeId => ({ tradeId, reservedAt: reservedAt[tradeId] ?? null }));
  },
};
