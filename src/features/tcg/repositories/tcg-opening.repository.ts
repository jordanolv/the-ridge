import TcgBoosterOpeningModel, { type TcgBoosterOpeningDoc } from '../models/tcg-booster-opening.model';
import type { TcgOpeningCard, TcgOpeningRecord, TcgOpeningStore } from '../services/tcg-opening.store';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

const storedCards = (cards: readonly TcgOpeningCard[]) => cards.map(({ cardId, rarity, isNew }) => ({ cardId, rarity, firstCopy: isNew }));

function toRecord(doc: TcgBoosterOpeningDoc): TcgOpeningRecord {
  return {
    openingId: doc.openingId,
    guildId: doc.guildId,
    userId: doc.userId,
    requestId: doc.requestId,
    boosterId: doc.boosterId,
    source: doc.source,
    state: doc.state,
    refusal: doc.refusal ?? null,
    cards: (doc.cards ?? []).map(({ cardId, rarity, firstCopy }) => ({ cardId, rarity, isNew: !!firstCopy })),
    createdAt: doc.createdAt,
    publishStatus: doc.publishStatus ?? null,
    publishDeadlineAt: doc.publishDeadlineAt ?? null,
    revealedAt: doc.revealedAt ?? null,
    publishAttempts: doc.publishAttempts ?? 0,
    publishLeaseUntil: doc.publishLeaseUntil ?? null,
    firstPublishAttemptAt: doc.firstPublishAttemptAt ?? null,
    nextAttemptAt: doc.nextAttemptAt ?? null,
    publishChannelId: doc.publishChannelId ?? null,
    publishedMessageId: doc.publishedMessageId ?? null,
    publishError: doc.publishError ?? null,
  };
}

const readyToRetry = (now: Date) => ({ $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] });
const due = (now: Date) => ({ $or: [{ revealedAt: { $ne: null } }, { publishDeadlineAt: { $lte: now } }] });
const insideNonceWindow = (nonceSince: Date) => ({ $or: [{ firstPublishAttemptAt: null }, { firstPublishAttemptAt: { $gte: nonceSince } }] });
const claimable = (now: Date, nonceSince: Date) => ({
  $or: [
    { publishStatus: 'pending', $and: [due(now), readyToRetry(now), insideNonceWindow(nonceSince)] },
    { publishStatus: 'publishing', publishLeaseUntil: { $lt: now }, firstPublishAttemptAt: { $gte: nonceSince } },
  ],
});
const uncertain = (now: Date, nonceSince: Date) => ({
  firstPublishAttemptAt: { $lt: nonceSince },
  $or: [{ publishStatus: 'pending' }, { publishStatus: 'publishing', publishLeaseUntil: { $lt: now } }],
});

export const TcgOpeningRepository: TcgOpeningStore = {
  async reserve(opening) {
    try {
      await TcgBoosterOpeningModel.create({ ...opening, cards: storedCards(opening.cards), state: 'opening' });
      return null;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const existing = await TcgBoosterOpeningModel.findOne({ guildId: opening.guildId, userId: opening.userId, requestId: opening.requestId }).lean<TcgBoosterOpeningDoc>();
      if (!existing) throw error;
      return toRecord(existing);
    }
  },

  async find(openingId) {
    const doc = await TcgBoosterOpeningModel.findOne({ openingId }).lean<TcgBoosterOpeningDoc>();
    return doc ? toRecord(doc) : null;
  },

  async findByRequest(guildId, userId, requestId) {
    const doc = await TcgBoosterOpeningModel.findOne({ guildId, userId, requestId }).lean<TcgBoosterOpeningDoc>();
    return doc ? toRecord(doc) : null;
  },

  async settleOpened(openingId, cards, publishDeadlineAt) {
    await TcgBoosterOpeningModel.updateOne(
      { openingId, state: 'opening' },
      { $set: { state: 'opened', cards: storedCards(cards), publishStatus: 'pending', publishDeadlineAt } },
    );
  },

  async settleRefused(openingId, refusal) {
    await TcgBoosterOpeningModel.updateOne({ openingId, state: 'opening' }, { $set: { state: 'refused', refusal } });
  },

  async staleOpenings(before, limit) {
    const docs = await TcgBoosterOpeningModel.find({ state: 'opening', createdAt: { $lt: before } }).sort({ createdAt: 1 }).limit(limit).lean<TcgBoosterOpeningDoc[]>();
    return docs.map(toRecord);
  },

  async markRevealed(openingId, at) {
    await TcgBoosterOpeningModel.updateOne({ openingId, state: 'opened', revealedAt: null }, { $set: { revealedAt: at } });
  },

  async claimPublication(openingId, now, leaseUntil, nonceSince) {
    const doc = await TcgBoosterOpeningModel.findOneAndUpdate(
      { openingId, state: 'opened', ...claimable(now, nonceSince) },
      [
        {
          $set: {
            publishStatus: 'publishing',
            publishLeaseUntil: leaseUntil,
            publishAttempts: { $add: [{ $ifNull: ['$publishAttempts', 0] }, 1] },
            firstPublishAttemptAt: { $ifNull: ['$firstPublishAttemptAt', now] },
          },
        },
      ],
      { new: true },
    ).lean<TcgBoosterOpeningDoc>();
    return doc ? toRecord(doc) : null;
  },

  async completePublication(openingId, leaseUntil, outcome) {
    const patch = {
      publishStatus: outcome.status,
      publishChannelId: outcome.channelId,
      publishLeaseUntil: null,
      publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
      publishError: outcome.status === 'published' ? null : outcome.error,
      nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
      ...(outcome.status === 'pending' && !outcome.reachedDiscord ? { firstPublishAttemptAt: null } : {}),
    };
    const res = await TcgBoosterOpeningModel.updateOne({ openingId, publishStatus: 'publishing', publishLeaseUntil: leaseUntil }, { $set: patch });
    return res.modifiedCount === 1;
  },

  async duePublications(now, nonceSince, limit) {
    const docs = await TcgBoosterOpeningModel.find(
      { state: 'opened', ...claimable(now, nonceSince) },
      { openingId: 1 },
    )
      .sort({ publishDeadlineAt: 1 })
      .limit(limit)
      .lean<{ openingId: string }[]>();
    return docs.map(doc => doc.openingId);
  },

  async abandonUncertain(now, nonceSince, limit) {
    const docs = await TcgBoosterOpeningModel.find({ state: 'opened', ...uncertain(now, nonceSince) }).limit(limit).lean<TcgBoosterOpeningDoc[]>();
    const abandoned: TcgOpeningRecord[] = [];
    for (const doc of docs) {
      const res = await TcgBoosterOpeningModel.updateOne(
        { openingId: doc.openingId, ...uncertain(now, nonceSince) },
        { $set: { publishStatus: 'failed', publishLeaseUntil: null, publishError: 'issue de l’envoi inconnue, pas de renvoi' } },
      );
      if (res.modifiedCount === 1) abandoned.push(toRecord(doc));
    }
    return abandoned;
  },
};
