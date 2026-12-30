import type { ArenaChannelRecord, ArenaChannelStore } from '../arena.ports';
import ArenaChannelModel, { type ArenaChannelDoc } from '../models/arena-channel.model';

const DUPLICATE_KEY = 11000;

const toRecord = (doc: ArenaChannelDoc): ArenaChannelRecord => ({
  editionId: doc.editionId,
  mode: doc.mode,
  layout: doc.layout ?? 'channel',
  channelId: doc.channelId ?? null,
  categoryId: doc.categoryId ?? null,
  discussionId: doc.discussionId ?? null,
  replays: (doc.replays ?? []).map(post => ({ ...post, revealedAt: post.revealedAt ?? null })),
  tracker: doc.tracker ?? null,
  posted: doc.posted ?? [],
  fallbackReason: doc.fallbackReason ?? null,
  archiveAttempts: doc.archiveAttempts ?? 0,
  lostAt: doc.lostAt ?? null,
  archivedAt: doc.archivedAt ?? null,
  deletedAt: doc.deletedAt ?? null,
  purge: doc.purge ?? null,
  createdAt: doc.createdAt,
});

export const ArenaChannelRepository: ArenaChannelStore = {
  async byEdition(editionId) {
    const doc = await ArenaChannelModel.findOne({ editionId }).lean<ArenaChannelDoc>();
    return doc ? toRecord(doc) : null;
  },

  async create(record) {
    try {
      await ArenaChannelModel.create(record);
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
      throw error;
    }
  },

  async claim(editionId, key) {
    const result = await ArenaChannelModel.updateOne({ editionId, posted: { $ne: key } }, { $push: { posted: key } });
    return result.modifiedCount === 1;
  },

  async release(editionId, key) {
    await ArenaChannelModel.updateOne({ editionId }, { $pull: { posted: key } });
  },

  async update(editionId, patch) {
    await ArenaChannelModel.updateOne({ editionId }, { $set: patch });
  },

  async addReplays(editionId, posts) {
    const result = await ArenaChannelModel.updateOne({ editionId, 'replays.matchId': { $nin: posts.map(post => post.matchId) } }, { $push: { replays: { $each: [...posts] } } });
    return result.modifiedCount === 1;
  },

  async markRevealed(editionId, matchId, at) {
    await ArenaChannelModel.updateOne({ editionId, replays: { $elemMatch: { matchId, revealedAt: null } } }, { $set: { 'replays.$.revealedAt': at } });
  },

  async maintained() {
    const docs = await ArenaChannelModel.find({ deletedAt: null, $or: [{ archivedAt: null }, { mode: 'dedicated', lostAt: null }, { mode: 'dedicated', layout: 'category' }, { purge: { $ne: null } }] }).lean<ArenaChannelDoc[]>();
    return docs.map(toRecord);
  },

  async purging() {
    const docs = await ArenaChannelModel.find({ deletedAt: null, purge: { $ne: null } }).select({ editionId: 1 }).lean<Pick<ArenaChannelDoc, 'editionId'>[]>();
    return docs.map(doc => doc.editionId);
  },
};
