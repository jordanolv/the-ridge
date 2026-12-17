import RlPodiumModel, { IRlPodium } from '../models/rl-podium.model';
import RlPodiumRewardModel from '../models/rl-podium-reward.model';
import { PODIUM_MAX_ATTEMPTS } from '../rocket-league.constants';
import { RlPodiumStore, RlRewardStore, StoredPodium } from '../rl-ranks.types';
import { toSnapshot, toSnapshotDoc } from './rl-link.repository';

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

function toPodium(doc: IRlPodium): StoredPodium {
  return {
    week: doc.week,
    fromS: doc.fromS,
    toS: doc.toS,
    participants: doc.participants,
    categories: doc.categories.map((c) => ({
      category: c.category,
      entries: c.entries.map((e) => ({
        discordId: e.discordId, epicName: e.epicName, value: e.value, detail: e.detail ?? null, reward: e.reward, alreadyRewarded: e.alreadyRewarded,
      })),
    })),
    snapshots: (doc.snapshots ?? []).flatMap((s) => {
      const snapshot = toSnapshot(s.snapshot);
      return snapshot ? [{ accountId: s.accountId, snapshot }] : [];
    }),
    baselinesSaved: Boolean(doc.baselinesSaved),
    rewardsPaid: Boolean(doc.rewardsPaid),
    payAttempts: doc.payAttempts ?? 0,
    postedAt: doc.postedAt ? Math.floor(doc.postedAt.getTime() / 1000) : null,
    postAttempts: doc.postAttempts ?? 0,
  };
}

export const RlPodiumRepository: RlPodiumStore & { latest(): Promise<StoredPodium | null> } = {
  async find(week) {
    const doc = await RlPodiumModel.findOne({ week });
    return doc ? toPodium(doc) : null;
  },

  async findUnfinished(sinceS) {
    const doc = await RlPodiumModel.findOne({
      toS: { $gte: sinceS },
      $or: [
        { baselinesSaved: false },
        { rewardsPaid: false },
        { postedAt: null, postAttempts: { $lt: PODIUM_MAX_ATTEMPTS } },
      ],
    }).sort({ toS: -1 });
    return doc ? toPodium(doc) : null;
  },

  async latest() {
    const doc = await RlPodiumModel.findOne().sort({ toS: -1 });
    return doc ? toPodium(doc) : null;
  },

  async create(podium) {
    try {
      await RlPodiumModel.create({
        ...podium,
        snapshots: podium.snapshots.map((s) => ({ accountId: s.accountId, snapshot: toSnapshotDoc(s.snapshot) })),
        baselinesSaved: false,
        rewardsPaid: false,
        payAttempts: 0,
        postedAt: null,
        postAttempts: 0,
      });
      return true;
    } catch (error) {
      if (isDuplicateKey(error)) return false;
      throw error;
    }
  },

  async markBaselinesSaved(week) {
    await RlPodiumModel.updateOne({ week }, { $set: { baselinesSaved: true } });
  },

  async markRewardsPaid(week) {
    await RlPodiumModel.updateOne({ week }, { $set: { rewardsPaid: true } });
  },

  async recordPayFailure(week) {
    await RlPodiumModel.updateOne({ week }, { $inc: { payAttempts: 1 } });
  },

  async claimPost(week, nowS) {
    const claimed = await RlPodiumModel.findOneAndUpdate({ week, postedAt: null }, { $set: { postedAt: new Date(nowS * 1000) } });
    return claimed !== null;
  },

  async releasePost(week) {
    await RlPodiumModel.updateOne({ week }, { $set: { postedAt: null }, $inc: { postAttempts: 1 } });
  },
};

export const RlRewardRepository: RlRewardStore = {
  async rewardedIn(week) {
    return (await RlPodiumRewardModel.find({ week }, { discordId: 1 })).map((r) => r.discordId);
  },

  async claim(week, discordId, category, amount, nowS) {
    try {
      await RlPodiumRewardModel.create({ week, discordId, category, amount, at: new Date(nowS * 1000), paid: false });
      return true;
    } catch (error) {
      if (isDuplicateKey(error)) return false;
      throw error;
    }
  },

  async confirm(week, discordId) {
    await RlPodiumRewardModel.updateOne({ week, discordId }, { $set: { paid: true } });
  },

  async release(week, discordId) {
    await RlPodiumRewardModel.deleteOne({ week, discordId, paid: false });
  },

  async find(week, discordId) {
    const doc = await RlPodiumRewardModel.findOne({ week, discordId });
    return doc ? { paid: Boolean(doc.paid), claimedAt: Math.floor(doc.at.getTime() / 1000) } : null;
  },
};
