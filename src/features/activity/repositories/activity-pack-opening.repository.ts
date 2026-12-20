import ActivityPackOpeningModel from '../models/activity-pack-opening.model';
import { reservedRecord, type PackOpeningRecord, type PackOpeningStore } from '../services/pack-opening.store';

const DUPLICATE_KEY = 11000;

const toRecord = (doc: unknown): PackOpeningRecord => {
  const { _id, __v, ...record } = doc as PackOpeningRecord & { _id?: unknown; __v?: unknown };
  return {
    ...record,
    recoveryChecks: record.recoveryChecks ?? 0,
    nextRecoveryCheckAt: record.nextRecoveryCheckAt ?? null,
    cards: record.cards.map(({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded })),
  };
};

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === DUPLICATE_KEY;

const readyToRetry = (now: Date) => ({ $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] });
const leaseExpired = (now: Date) => ({ publishStatus: 'publishing', publishLeaseUntil: { $lt: now } });

export const ActivityPackOpeningRepository: PackOpeningStore = {
  async reserve(opening) {
    try {
      await ActivityPackOpeningModel.create(reservedRecord(opening));
      return null;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const existing = await ActivityPackOpeningModel.findOne({ userId: opening.userId, requestId: opening.requestId }).lean();
      if (!existing) throw error;
      return toRecord(existing);
    }
  },

  async find(openingId) {
    const doc = await ActivityPackOpeningModel.findOne({ openingId }).lean();
    return doc ? toRecord(doc) : null;
  },

  async settle(openingId, settlement) {
    if (settlement.state === 'opened') {
      await ActivityPackOpeningModel.updateOne(
        { openingId, $or: [{ state: 'opening' }, { state: 'refused', refusal: 'interrupted' }] },
        {
          $set: {
            state: 'opened',
            refusal: null,
            cards: settlement.cards,
            publishStatus: 'pending',
            nextRecoveryCheckAt: null,
          },
          $max: { publishDeadlineAt: settlement.publishDeadlineAt },
        },
      );
      return;
    }
    await ActivityPackOpeningModel.updateOne(
      { openingId, state: 'opening' },
      { $set: { state: 'refused', refusal: settlement.refusal, nextRecoveryCheckAt: settlement.nextRecoveryCheckAt ?? null } },
    );
  },

  async postponeDeadline(openingId, at) {
    await ActivityPackOpeningModel.updateOne(
      { openingId, $or: [{ publishStatus: 'pending' }, { state: 'opening' }] },
      { $max: { publishDeadlineAt: at } },
    );
  },

  async markRevealed(openingId, at) {
    const doc = await ActivityPackOpeningModel.findOneAndUpdate(
      { openingId, state: 'opened', revealedAt: null },
      { $set: { revealedAt: at } },
      { new: true },
    ).lean();
    return doc ? toRecord(doc) : null;
  },

  async claimPublication(openingId, now, leaseUntil) {
    const doc = await ActivityPackOpeningModel.findOneAndUpdate(
      { openingId, state: 'opened', $or: [{ publishStatus: 'pending', ...readyToRetry(now) }, leaseExpired(now)] },
      { $set: { publishStatus: 'publishing', publishLeaseUntil: leaseUntil }, $inc: { publishAttempts: 1 } },
      { new: true },
    ).lean();
    return doc ? toRecord(doc) : null;
  },

  async bindPublicationChannel(openingId, leaseUntil, channelId) {
    const res = await ActivityPackOpeningModel.updateOne(
      { openingId, publishStatus: 'publishing', publishLeaseUntil: leaseUntil, publishChannelId: null },
      { $set: { publishChannelId: channelId } },
    );
    return res.modifiedCount === 1;
  },

  async completePublication(openingId, leaseUntil, outcome) {
    const patch = {
      publishStatus: outcome.status,
      publishChannelId: outcome.channelId,
      publishLeaseUntil: null,
      publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
      publishError: outcome.status === 'published' ? null : outcome.error,
      nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
    };
    const res = await ActivityPackOpeningModel.updateOne({ openingId, publishStatus: 'publishing', publishLeaseUntil: leaseUntil }, { $set: patch });
    return res.modifiedCount === 1;
  },

  async duePublications(now, limit) {
    const docs = await ActivityPackOpeningModel.find(
      {
        state: 'opened',
        $or: [
          { publishStatus: 'pending', $and: [{ $or: [{ revealedAt: { $ne: null } }, { publishDeadlineAt: { $lte: now } }] }, readyToRetry(now)] },
          leaseExpired(now),
        ],
      },
      { openingId: 1 },
    )
      .sort({ publishDeadlineAt: 1 })
      .limit(limit)
      .lean();
    return docs.map(doc => doc.openingId);
  },

  async pendingOpenings(now, limit) {
    const [opening, interrupted] = await Promise.all([
      ActivityPackOpeningModel.find({ state: 'opening' }).sort({ createdAt: 1 }).limit(limit).lean(),
      ActivityPackOpeningModel.find({ state: 'refused', refusal: 'interrupted', nextRecoveryCheckAt: { $lte: now } })
        .sort({ nextRecoveryCheckAt: 1 })
        .limit(limit)
        .lean(),
    ]);
    return [...opening, ...interrupted].map(toRecord);
  },

  async scheduleRecoveryCheck(openingId, nextCheckAt) {
    await ActivityPackOpeningModel.updateOne(
      { openingId, state: 'refused', refusal: 'interrupted' },
      { $inc: { recoveryChecks: 1 }, $set: { nextRecoveryCheckAt: nextCheckAt } },
    );
  },
};
