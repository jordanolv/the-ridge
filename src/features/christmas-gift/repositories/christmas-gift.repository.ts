import { isValidObjectId } from 'mongoose';
import { EMPTY_CHRISTMAS_GIFT_MESSAGE, type ChristmasGiftClaim } from '../christmas-gift.types';
import ChristmasGiftClaimModel, { type ChristmasGiftClaimDoc } from '../models/christmas-gift-claim.model';
import ChristmasGiftMessageModel from '../models/christmas-gift-message.model';
import type { ChristmasGiftClaimStore } from '../services/christmas-gift-claim.service';
import type { ChristmasGiftMessageStore } from '../services/christmas-gift-message.service';

const DUPLICATE_KEY = 11000;

type StoredClaim = ChristmasGiftClaimDoc & { _id: unknown };

function toClaim(doc: StoredClaim): ChristmasGiftClaim {
  return {
    id: String(doc._id),
    guildId: doc.guildId,
    userId: doc.userId,
    year: doc.year,
    tier: doc.tier,
    rewards: doc.rewards,
    claimedAt: doc.claimedAt,
    grantedSteps: doc.grantedSteps ?? [],
    settledAt: doc.settledAt ?? null,
    announcedAt: doc.announcedAt ?? null,
  };
}

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === DUPLICATE_KEY;

async function findClaim(guildId: string, userId: string, year: number): Promise<ChristmasGiftClaim | null> {
  const doc = await ChristmasGiftClaimModel.findOne({ guildId, userId, year }).lean<StoredClaim>();
  return doc ? toClaim(doc) : null;
}

export const ChristmasGiftClaimRepository: ChristmasGiftClaimStore = {
  async reserve(claim) {
    try {
      const doc = await ChristmasGiftClaimModel.create({ ...claim, grantedSteps: [], deliveryLeaseUntil: null, settledAt: null, announcedAt: null });
      return { created: true, claim: toClaim(doc.toObject() as StoredClaim) };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const existing = await findClaim(claim.guildId, claim.userId, claim.year);
      if (!existing) throw error;
      return { created: false, claim: existing };
    }
  },

  find: findClaim,

  async takeDelivery(claimId, now, until) {
    if (!isValidObjectId(claimId)) return false;
    const res = await ChristmasGiftClaimModel.updateOne(
      { _id: claimId, settledAt: null, $or: [{ deliveryLeaseUntil: null }, { deliveryLeaseUntil: { $lte: now } }] },
      { $set: { deliveryLeaseUntil: until } },
    );
    return res.modifiedCount === 1;
  },

  async releaseDelivery(claimId) {
    await ChristmasGiftClaimModel.updateOne({ _id: claimId }, { $set: { deliveryLeaseUntil: null } });
  },

  async markSettled(claimId, at) {
    await ChristmasGiftClaimModel.updateOne({ _id: claimId }, { $set: { settledAt: at, deliveryLeaseUntil: null } });
  },

  async takeStep(claimId, step) {
    const res = await ChristmasGiftClaimModel.updateOne({ _id: claimId, grantedSteps: { $ne: step } }, { $addToSet: { grantedSteps: step } });
    return res.modifiedCount === 1;
  },

  async releaseStep(claimId, step) {
    await ChristmasGiftClaimModel.updateOne({ _id: claimId }, { $pull: { grantedSteps: step } });
  },

  async takeAnnouncement(claimId, at) {
    const res = await ChristmasGiftClaimModel.updateOne({ _id: claimId, announcedAt: null }, { $set: { announcedAt: at } });
    return res.modifiedCount === 1;
  },

  countForYear(guildId, year) {
    return ChristmasGiftClaimModel.countDocuments({ guildId, year });
  },
};

export const ChristmasGiftMessageRepository: ChristmasGiftMessageStore = {
  async find(guildId) {
    const doc = await ChristmasGiftMessageModel.findOne({ guildId }).lean();
    if (!doc) return { ...EMPTY_CHRISTMAS_GIFT_MESSAGE };
    return { channelId: doc.channelId ?? null, messageId: doc.messageId ?? null, signature: doc.signature ?? null };
  },

  async save(guildId, state) {
    await ChristmasGiftMessageModel.updateOne({ guildId }, { $set: { ...state } }, { upsert: true });
  },

  async guildsWithMessage() {
    const docs = await ChristmasGiftMessageModel.find({ messageId: { $ne: null } }, { guildId: 1 }).lean();
    return docs.map(doc => doc.guildId);
  },
};
