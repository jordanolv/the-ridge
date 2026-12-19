import type { HighlightStateStore } from '../highlights.types';
import HighlightDailyStreakModel from '../models/highlight-daily-streak.model';
import HighlightLeaderModel from '../models/highlight-leader.model';
import HighlightRlRankModel from '../models/highlight-rl-rank.model';

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

const notAnnouncedSince = (announcedBefore: Date) => [{ announcedAt: null }, { announcedAt: { $lte: announcedBefore } }];

async function insertedOnce(upsert: () => Promise<{ upsertedCount: number }>): Promise<boolean> {
  try {
    return (await upsert()).upsertedCount === 1;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
}

export const HighlightStateRepository: HighlightStateStore = {
  rlRanks: {
    initialize: (key, tier) =>
      insertedOnce(() => HighlightRlRankModel.updateOne(key, { $setOnInsert: { bestTier: tier, announcedAt: null } }, { upsert: true })),

    async raise(key, tier) {
      await HighlightRlRankModel.updateOne(key, { $max: { bestTier: tier } });
    },

    async claimRankUp(key, tier, now, announcedBefore) {
      const result = await HighlightRlRankModel.updateOne(
        { ...key, bestTier: { $lt: tier }, $or: notAnnouncedSince(announcedBefore) },
        { $set: { bestTier: tier, announcedAt: now } },
      );
      return result.modifiedCount === 1;
    },
  },

  leader: {
    async find(guildId) {
      const doc = await HighlightLeaderModel.findOne({ guildId }).lean();
      return doc ? { userId: doc.userId, announcedAt: doc.announcedAt ?? null } : null;
    },

    initialize: (guildId, userId) =>
      insertedOnce(() => HighlightLeaderModel.updateOne({ guildId }, { $setOnInsert: { userId, announcedAt: null } }, { upsert: true })),

    async replace(guildId, previousUserId, userId) {
      const result = await HighlightLeaderModel.updateOne({ guildId, userId: previousUserId }, { $set: { userId } });
      return result.modifiedCount === 1;
    },

    async claim(guildId, previousUserId, userId, now, announcedBefore) {
      const result = await HighlightLeaderModel.updateOne(
        { guildId, userId: previousUserId, $or: notAnnouncedSince(announcedBefore) },
        { $set: { userId, announcedAt: now } },
      );
      return result.modifiedCount === 1;
    },
  },

  dailyStreaks: {
    async claim(key, now) {
      try {
        await HighlightDailyStreakModel.create({ ...key, announcedAt: now });
        return true;
      } catch (error) {
        if (isDuplicateKey(error)) return false;
        throw error;
      }
    },
  },
};
