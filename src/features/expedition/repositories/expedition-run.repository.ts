import { isDuplicateKeyError } from '../../../shared/utils/mongo';
import type { ExpeditionRun } from '../expedition.types';
import ExpeditionRunModel, { type ExpeditionRunDoc } from '../models/expedition-run.model';
import { activeKey, newRunRecord, type ExpeditionRunStore } from '../services/expedition.store';

function toRun(doc: ExpeditionRunDoc): ExpeditionRun {
  return {
    runId: doc.runId,
    guildId: doc.guildId,
    userId: doc.userId,
    category: doc.category,
    startedAt: doc.startedAt,
    endsAt: doc.endsAt,
    draw: { mountainId: doc.draw.mountainId, rarity: doc.draw.rarity, isNew: doc.draw.isNew, fragments: doc.draw.fragments, booster: doc.draw.booster },
    status: doc.status,
    price: doc.price ?? 0,
    paidAt: doc.paidAt ?? null,
    paymentLogged: doc.paymentLogged ?? false,
    cancelReason: doc.cancelReason ?? null,
    cancelledAt: doc.cancelledAt ?? null,
    arrivedNew: doc.arrivedNew ?? null,
    settledAt: doc.settledAt ?? null,
    publishStatus: doc.publishStatus ?? null,
    publishAttempts: doc.publishAttempts ?? 0,
    publishLeaseUntil: doc.publishLeaseUntil ?? null,
    firstPublishAttemptAt: doc.firstPublishAttemptAt ?? null,
    publishReachedDiscord: doc.publishReachedDiscord ?? false,
    nextAttemptAt: doc.nextAttemptAt ?? null,
    publishChannelId: doc.publishChannelId ?? null,
    publishedMessageId: doc.publishedMessageId ?? null,
    publishError: doc.publishError ?? null,
  };
}

const readyToRetry = (now: Date) => ({ $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] });
const insideNonceWindow = (nonceSince: Date) => ({ $or: [{ firstPublishAttemptAt: null }, { firstPublishAttemptAt: { $gte: nonceSince } }] });
const claimable = (now: Date, nonceSince: Date) => ({
  $or: [
    { publishStatus: 'pending', $and: [readyToRetry(now), insideNonceWindow(nonceSince)] },
    { publishStatus: 'publishing', publishLeaseUntil: { $lt: now }, firstPublishAttemptAt: { $gte: nonceSince } },
  ],
});
const uncertain = (now: Date, nonceSince: Date) => ({
  $or: [
    { publishStatus: 'pending', firstPublishAttemptAt: { $lt: nonceSince } },
    { publishStatus: 'publishing', publishLeaseUntil: { $lt: now }, firstPublishAttemptAt: { $lt: nonceSince } },
  ],
});

export const ExpeditionRunRepository: ExpeditionRunStore = {
  async active(guildId, userId) {
    const doc = await ExpeditionRunModel.findOne({ activeKey: activeKey(guildId, userId) }).lean<ExpeditionRunDoc>();
    return doc ? toRun(doc) : null;
  },

  async start(run) {
    try {
      await ExpeditionRunModel.create({ ...newRunRecord(run), activeKey: activeKey(run.guildId, run.userId) });
      return true;
    } catch (error) {
      if (isDuplicateKeyError(error)) return false;
      throw error;
    }
  },

  async find(runId) {
    const doc = await ExpeditionRunModel.findOne({ runId }).lean<ExpeditionRunDoc>();
    return doc ? toRun(doc) : null;
  },

  async due(now, limit) {
    const docs = await ExpeditionRunModel.find({ status: 'active', endsAt: { $lte: now } }).sort({ endsAt: 1 }).limit(limit).lean<ExpeditionRunDoc[]>();
    return docs.map(toRun);
  },

  async confirmPayment(runId, at) {
    const res = await ExpeditionRunModel.updateOne({ runId, status: 'paying' }, { $set: { status: 'active', paidAt: at } });
    return res.modifiedCount === 1;
  },

  async cancelPayment(runId, reason, at) {
    const res = await ExpeditionRunModel.updateOne(
      { runId, status: 'paying' },
      { $set: { status: 'cancelled', activeKey: null, cancelReason: reason, cancelledAt: at } },
    );
    return res.modifiedCount === 1;
  },

  async unpaid(startedBefore, limit) {
    const docs = await ExpeditionRunModel.find({ status: 'paying', startedAt: { $lte: startedBefore } }).sort({ startedAt: 1 }).limit(limit).lean<ExpeditionRunDoc[]>();
    return docs.map(toRun);
  },

  async unloggedPayments(paidBefore, limit) {
    const docs = await ExpeditionRunModel.find({ paidAt: { $ne: null, $lte: paidBefore }, paymentLogged: false }).sort({ paidAt: 1 }).limit(limit).lean<ExpeditionRunDoc[]>();
    return docs.map(toRun);
  },

  async markPaymentLogged(runId) {
    await ExpeditionRunModel.updateOne({ runId }, { $set: { paymentLogged: true } });
  },

  async fixArrival(runId, arrivedNew) {
    await ExpeditionRunModel.updateOne({ runId, arrivedNew: null }, { $set: { arrivedNew } });
    return this.find(runId);
  },

  async settle(runId, at) {
    const res = await ExpeditionRunModel.updateOne(
      { runId, status: 'active' },
      { $set: { status: 'settled', activeKey: null, settledAt: at, publishStatus: 'pending' } },
    );
    return res.modifiedCount === 1;
  },

  async claimPublication(runId, now, leaseUntil, nonceSince) {
    const doc = await ExpeditionRunModel.findOneAndUpdate(
      { runId, status: 'settled', ...claimable(now, nonceSince) },
      [
        {
          $set: {
            publishStatus: 'publishing',
            publishLeaseUntil: leaseUntil,
            publishAttempts: { $add: [{ $ifNull: ['$publishAttempts', 0] }, 1] },
            firstPublishAttemptAt: { $ifNull: ['$firstPublishAttemptAt', now] },
            publishReachedDiscord: { $or: [{ $ifNull: ['$publishReachedDiscord', false] }, { $eq: ['$publishStatus', 'publishing'] }] },
          },
        },
      ],
      { new: true },
    ).lean<ExpeditionRunDoc>();
    return doc ? toRun(doc) : null;
  },

  async completePublication(runId, leaseUntil, outcome) {
    const patch = {
      publishStatus: outcome.status,
      publishChannelId: outcome.channelId,
      publishLeaseUntil: null,
      publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
      publishError: outcome.status === 'published' ? null : outcome.error,
      nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
      ...(outcome.status === 'pending' && outcome.reachedDiscord ? { publishReachedDiscord: true } : {}),
      ...(outcome.status === 'pending' && !outcome.reachedDiscord ? { firstPublishAttemptAt: null } : {}),
    };
    const res = await ExpeditionRunModel.updateOne({ runId, publishStatus: 'publishing', publishLeaseUntil: leaseUntil }, { $set: patch });
    return res.modifiedCount === 1;
  },

  async duePublications(now, nonceSince, limit) {
    const docs = await ExpeditionRunModel.find({ status: 'settled', ...claimable(now, nonceSince) }, { runId: 1 })
      .sort({ settledAt: 1 })
      .limit(limit)
      .lean<{ runId: string }[]>();
    return docs.map(doc => doc.runId);
  },

  async abandonUncertain(now, nonceSince, limit) {
    const docs = await ExpeditionRunModel.find({ status: 'settled', ...uncertain(now, nonceSince) }).limit(limit).lean<ExpeditionRunDoc[]>();
    const abandoned: ExpeditionRun[] = [];
    for (const doc of docs) {
      const res = await ExpeditionRunModel.updateOne(
        { runId: doc.runId, ...uncertain(now, nonceSince) },
        { $set: { publishStatus: 'failed', publishLeaseUntil: null, publishError: 'issue de l’envoi inconnue, pas de renvoi' } },
      );
      if (res.modifiedCount === 1) abandoned.push(toRun(doc));
    }
    return abandoned;
  },
};
