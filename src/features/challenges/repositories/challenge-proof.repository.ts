import { isValidObjectId } from 'mongoose';
import ChallengeProofModel from '../models/challenge-proof.model';
import { ProofRecord, ProofStore } from '../challenge.types';

type LeanProof = Omit<ProofRecord, 'id'> & { _id: unknown };

function toRecord(doc: LeanProof | null): ProofRecord | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  delete (rest as { __v?: number }).__v;
  return { ...rest, id: String(_id) } as ProofRecord;
}

const DUPLICATE_KEY = 11000;

export const ChallengeProofRepository: ProofStore = {
  async insert(proof) {
    try {
      const doc = await ChallengeProofModel.create(proof);
      return { proof: toRecord(doc.toObject() as unknown as LeanProof)!, created: true };
    } catch (error) {
      if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      const existing = await ChallengeProofModel.findOne({ messageId: proof.messageId }).lean<LeanProof>();
      return { proof: toRecord(existing)!, created: false };
    }
  },

  async get(id) {
    if (!isValidObjectId(id)) return null;
    return toRecord(await ChallengeProofModel.findById(id).lean<LeanProof>());
  },

  async listByChallenge(challengeId, statuses) {
    const filter = statuses ? { challengeId, status: { $in: statuses } } : { challengeId };
    const docs = await ChallengeProofModel.find(filter).sort({ postedAt: 1 }).lean<LeanProof[]>();
    return docs.map(d => toRecord(d)!);
  },

  async listUnsyncedCards(challengeId) {
    const docs = await ChallengeProofModel.find({ challengeId, cardSynced: false }).sort({ postedAt: 1 }).limit(25).lean<LeanProof[]>();
    return docs.map(d => toRecord(d)!);
  },

  async transition(id, from, patch, lockToken) {
    if (!isValidObjectId(id)) return null;
    const { id: _ignored, ...set } = patch;
    const doc = await ChallengeProofModel.findOneAndUpdate(
      { _id: id, status: { $in: from }, ...(lockToken === undefined ? {} : { lockToken }) },
      { $set: set },
      { new: true },
    ).lean<LeanProof>();
    return toRecord(doc);
  },

  async patchCard(id, patch) {
    if (!isValidObjectId(id)) return;
    await ChallengeProofModel.updateOne({ _id: id }, { $set: patch });
  },
};
