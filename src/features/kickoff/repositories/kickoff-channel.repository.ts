import type { KickoffChannelRecord, KickoffChannelStore } from '../kickoff.ports';
import KickoffChannelModel, { type KickoffChannelDoc } from '../models/kickoff-channel.model';

const DUPLICATE_KEY = 11000;

const toRecord = (doc: KickoffChannelDoc): KickoffChannelRecord => ({
  editionId: doc.editionId,
  mode: doc.mode,
  channelId: doc.channelId ?? null,
  tracker: doc.tracker ?? null,
  posted: doc.posted ?? [],
  fallbackReason: doc.fallbackReason ?? null,
  archiveAttempts: doc.archiveAttempts ?? 0,
  lostAt: doc.lostAt ?? null,
  archivedAt: doc.archivedAt ?? null,
  deletedAt: doc.deletedAt ?? null,
  createdAt: doc.createdAt,
});

export const KickoffChannelRepository: KickoffChannelStore = {
  async byEdition(editionId) {
    const doc = await KickoffChannelModel.findOne({ editionId }).lean<KickoffChannelDoc>();
    return doc ? toRecord(doc) : null;
  },

  async create(record) {
    try {
      await KickoffChannelModel.create(record);
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
      throw error;
    }
  },

  async claim(editionId, key) {
    const result = await KickoffChannelModel.updateOne({ editionId, posted: { $ne: key } }, { $push: { posted: key } });
    return result.modifiedCount === 1;
  },

  async release(editionId, key) {
    await KickoffChannelModel.updateOne({ editionId }, { $pull: { posted: key } });
  },

  async update(editionId, patch) {
    await KickoffChannelModel.updateOne({ editionId }, { $set: patch });
  },

  async maintained() {
    const docs = await KickoffChannelModel.find({ deletedAt: null, $or: [{ archivedAt: null }, { mode: 'dedicated', lostAt: null }] }).lean<KickoffChannelDoc[]>();
    return docs.map(toRecord);
  },
};
