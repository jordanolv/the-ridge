import { isValidObjectId } from 'mongoose';
import ChallengeModel from '../models/challenge.model';
import { ChallengeDiscordLinks, ChallengeMutable, ChallengeRecord, ChallengeStore } from '../challenge.types';
import { toMutable } from '../services/challenge-record';

type LeanChallenge = Omit<ChallengeRecord, 'id'> & { _id: unknown };

/** Les documents écrits avant la cible finale n'ont pas ces champs, et `lean` n'applique pas les défauts. */
export function withLegacyDefaults(record: ChallengeRecord): ChallengeRecord {
  return {
    ...record,
    finalTarget: record.finalTarget ?? null,
    allowSelfValidation: record.allowSelfValidation ?? false,
    validatorRoleId: record.validatorRoleId ?? null,
    milestones: record.milestones ?? [],
    proofOnlyThread: record.proofOnlyThread ?? false,
    milestoneAwards: record.milestoneAwards ?? [],
    state: {
      ...record.state,
      completedDay: record.state.completedDay ?? null,
      resetUndo: record.state.resetUndo ?? null,
      missedDaysFrom: record.state.missedDaysFrom ?? null,
    },
    recap: { ...record.recap, final: record.recap.final ?? false },
    discord: { ...record.discord, headerInvalidations: record.discord.headerInvalidations ?? 0 },
  };
}

function toRecord(doc: LeanChallenge | null): ChallengeRecord | null {
  if (!doc) return null;
  const { _id, ...rest } = doc as LeanChallenge & { __v?: number; updatedAt?: Date };
  delete (rest as { __v?: number }).__v;
  return withLegacyDefaults({ ...rest, id: String(_id) } as ChallengeRecord);
}

export const ChallengeRepository: ChallengeStore = {
  async create(input: ChallengeMutable) {
    const doc = await ChallengeModel.create({ ...toMutable(input), kind: 'daily-relay', revision: 0 });
    return toRecord(doc.toObject() as unknown as LeanChallenge)!;
  },

  async get(id) {
    if (!isValidObjectId(id)) return null;
    return toRecord(await ChallengeModel.findById(id).lean<LeanChallenge>());
  },

  async findByThread(threadId) {
    return toRecord(await ChallengeModel.findOne({ 'discord.threadId': threadId }).lean<LeanChallenge>());
  },

  async list() {
    const docs = await ChallengeModel.find().sort({ createdAt: -1 }).lean<LeanChallenge[]>();
    return docs.map(d => toRecord(d)!);
  },

  async listTracked() {
    const docs = await ChallengeModel.find({
      $or: [
        { status: { $in: ['publishing', 'published'] } },
        { 'contributions.reward.status': { $in: ['pending', 'failed'] } },
        { 'milestoneAwards.payouts.reward.status': { $in: ['pending', 'failed'] } },
        { status: 'closed', $expr: { $ne: ['$discord.headerSyncedRevision', '$revision'] } },
      ],
    }).lean<LeanChallenge[]>();
    return docs.map(d => toRecord(d)!);
  },

  async replace(id, expectedRevision, next) {
    if (!isValidObjectId(id)) return null;
    const doc = await ChallengeModel.findOneAndUpdate(
      { _id: id, revision: expectedRevision },
      { $set: toMutable(next), $inc: { revision: 1 } },
      { new: true },
    ).lean<LeanChallenge>();
    return toRecord(doc);
  },

  async removeDraft(id) {
    if (!isValidObjectId(id)) return false;
    const res = await ChallengeModel.deleteOne({ _id: id, status: 'draft', 'discord.headerMessageId': null });
    return res.deletedCount === 1;
  },

  async patchDiscord(id, patch: Partial<ChallengeDiscordLinks>) {
    if (!isValidObjectId(id)) return;
    const set = Object.fromEntries(Object.entries(patch).map(([key, value]) => [`discord.${key}`, value]));
    await ChallengeModel.updateOne({ _id: id }, { $set: set });
  },

  async invalidateHeader(id) {
    if (!isValidObjectId(id)) return;
    await ChallengeModel.updateOne({ _id: id }, {
      $set: { 'discord.headerSyncedRevision': -1 },
      $inc: { 'discord.headerInvalidations': 1 },
    });
  },

  async confirmHeader(id, revision, seenInvalidations) {
    if (!isValidObjectId(id)) return false;
    const seen = seenInvalidations === 0 ? { $in: [0, null] } : seenInvalidations;
    const res = await ChallengeModel.updateOne(
      { _id: id, 'discord.headerInvalidations': seen },
      { $set: { 'discord.headerSyncedRevision': revision, 'discord.lastError': null } },
    );
    return res.matchedCount === 1;
  },
};
