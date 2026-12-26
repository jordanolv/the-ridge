import { isValidObjectId } from 'mongoose';
import TcgIllustrationFileModel from '../models/tcg-illustration-file.model';
import TcgIllustrationItemModel from '../models/tcg-illustration-item.model';
import TcgIllustrationLotModel from '../models/tcg-illustration-lot.model';
import TcgIllustrationStudioModel from '../models/tcg-illustration-studio.model';
import TcgIllustrationSubjectModel from '../models/tcg-illustration-subject.model';
import TcgIllustrationSubmissionModel from '../models/tcg-illustration-submission.model';
import type {
  TcgIllustrationFileRecord,
  TcgIllustrationItemRecord,
  TcgIllustrationLotRecord,
  TcgIllustrationStore,
  TcgIllustrationSubjectRecord,
  TcgIllustrationSubmissionRecord,
} from '../services/tcg-illustration.store';

type Lean = Record<string, any>;

const DUPLICATE_KEY = 11000;
const isDuplicate = (error: unknown) => (error as { code?: number })?.code === DUPLICATE_KEY;
const onlyDuplicates = (error: unknown) => {
  const writeErrors = (error as { writeErrors?: { code?: number; err?: { code?: number } }[] })?.writeErrors;
  return Array.isArray(writeErrors) && writeErrors.length > 0 && writeErrors.every(entry => (entry.code ?? entry.err?.code) === DUPLICATE_KEY);
};

const validIds = (ids: readonly string[]) => ids.filter(id => isValidObjectId(id));
const FILE_META = '-data';

const fileRecord = (doc: Lean): TcgIllustrationFileRecord => ({
  id: String(doc._id),
  kind: doc.kind,
  ownerKey: doc.ownerKey,
  contentType: doc.contentType,
  byteSize: doc.byteSize,
  width: doc.width,
  height: doc.height,
  createdAt: doc.createdAt,
});

const subjectRecord = (doc: Lean): TcgIllustrationSubjectRecord => ({
  memberId: doc.memberId,
  displayName: doc.displayName,
  consent: { version: doc.consent.version, confirmedBy: doc.consent.confirmedBy, confirmedAt: doc.consent.confirmedAt },
  photoIds: [...(doc.photoIds ?? [])],
});

const lotRecord = (doc: Lean): TcgIllustrationLotRecord => ({
  id: String(doc._id),
  guildId: doc.guildId,
  requestId: doc.requestId,
  kind: doc.kind,
  plan: doc.plan,
  estimate: doc.estimate,
  createdBy: doc.createdBy,
  createdAt: doc.createdAt,
  cancelledAt: doc.cancelledAt ?? null,
});

const itemRecord = (doc: Lean): TcgIllustrationItemRecord => ({
  id: String(doc._id),
  guildId: doc.guildId,
  lotId: doc.lotId,
  key: doc.key,
  memberId: doc.memberId ?? null,
  memberName: doc.memberName ?? null,
  sceneId: doc.sceneId,
  outfitId: doc.outfitId ?? null,
  settingId: doc.settingId ?? null,
  rarity: doc.rarity,
  framing: doc.framing,
  variant: doc.variant,
  attempt: doc.attempt,
  status: doc.status,
  prompt: doc.prompt,
  referenceIds: [...(doc.referenceIds ?? [])],
  submissionId: doc.submissionId ?? null,
  candidateFileId: doc.candidateFileId ?? null,
  error: doc.error ?? null,
  costUsd: doc.costUsd ?? 0,
  assignment: doc.assignment ? { cardId: doc.assignment.cardId, assetId: doc.assignment.assetId, done: doc.assignment.done } : null,
  assignedCards: (doc.assignedCards ?? []).map((card: Lean) => ({ cardId: card.cardId, assetId: card.assetId })),
  updatedAt: doc.updatedAt,
});

const submissionRecord = (doc: Lean): TcgIllustrationSubmissionRecord => ({
  id: doc.submissionId,
  guildId: doc.guildId,
  lotId: doc.lotId,
  displayName: doc.displayName,
  model: doc.model,
  imageSize: doc.imageSize,
  items: (doc.items ?? []).map((item: Lean) => ({ itemId: item.itemId, attempt: item.attempt })),
  state: doc.state,
  providerName: doc.providerName ?? null,
  leaseUntil: doc.leaseUntil,
  nextPollAt: doc.nextPollAt,
  attempts: doc.attempts ?? 0,
  cancelAttempts: doc.cancelAttempts ?? 0,
  error: doc.error ?? null,
});

const due = (now: Date) => ({
  $or: [
    { state: 'creating', leaseUntil: { $lte: now } },
    { state: { $in: ['submitted', 'cancelling'] }, leaseUntil: { $lte: now }, nextPollAt: { $lte: now } },
  ],
});

export const TcgIllustrationRepository: TcgIllustrationStore = {
  async studio(guildId) {
    const doc = await TcgIllustrationStudioModel.findOne({ guildId }).lean<Lean>();
    if (!doc?.catalog || !doc.generation) return null;
    return { catalog: doc.catalog, generation: doc.generation, styleReferenceIds: [...(doc.styleReferenceIds ?? [])] };
  },

  async saveStudio(guildId, { catalog, generation }) {
    await TcgIllustrationStudioModel.updateOne({ guildId }, { $set: { catalog, generation }, $setOnInsert: { styleReferenceIds: [] } }, { upsert: true });
  },

  async addStyleReference(guildId, fileId, max) {
    const result = await TcgIllustrationStudioModel.updateOne({ guildId, [`styleReferenceIds.${max - 1}`]: { $exists: false } }, { $push: { styleReferenceIds: fileId } });
    return result.modifiedCount === 1;
  },

  async removeStyleReference(guildId, fileId) {
    const result = await TcgIllustrationStudioModel.updateOne({ guildId, styleReferenceIds: fileId }, { $pull: { styleReferenceIds: fileId } });
    return result.modifiedCount === 1;
  },

  async subjects(guildId) {
    return (await TcgIllustrationSubjectModel.find({ guildId }).sort({ displayName: 1 }).lean<Lean[]>()).map(subjectRecord);
  },

  async subject(guildId, memberId) {
    const doc = await TcgIllustrationSubjectModel.findOne({ guildId, memberId }).lean<Lean>();
    return doc ? subjectRecord(doc) : null;
  },

  async saveConsent(guildId, memberId, displayName, consent) {
    const doc = await TcgIllustrationSubjectModel.findOneAndUpdate(
      { guildId, memberId },
      { $set: { displayName, consent }, $setOnInsert: { photoIds: [] } },
      { upsert: true, new: true },
    ).lean<Lean>();
    return subjectRecord(doc!);
  },

  async addPhoto(guildId, memberId, fileId, max) {
    const result = await TcgIllustrationSubjectModel.updateOne({ guildId, memberId, [`photoIds.${max - 1}`]: { $exists: false } }, { $push: { photoIds: fileId } });
    return result.modifiedCount === 1;
  },

  async removePhoto(guildId, memberId, fileId) {
    const result = await TcgIllustrationSubjectModel.updateOne({ guildId, memberId, photoIds: fileId }, { $pull: { photoIds: fileId } });
    return result.modifiedCount === 1;
  },

  async removeSubject(guildId, memberId) {
    const doc = await TcgIllustrationSubjectModel.findOneAndDelete({ guildId, memberId }).lean<Lean>();
    return doc ? subjectRecord(doc) : null;
  },

  async saveFile(guildId, file) {
    const fields = { guildId, ...file, byteSize: file.data.length, createdAt: new Date() };
    if (file.kind !== 'candidate') return fileRecord((await TcgIllustrationFileModel.create(fields)).toObject());
    const filter = { guildId, kind: 'candidate', ownerKey: file.ownerKey };
    try {
      const doc = await TcgIllustrationFileModel.findOneAndUpdate(filter, { $setOnInsert: fields }, { upsert: true, new: true, projection: FILE_META }).lean<Lean>();
      return fileRecord(doc!);
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      return fileRecord((await TcgIllustrationFileModel.findOne(filter, FILE_META).lean<Lean>())!);
    }
  },

  async files(guildId, ids) {
    const valid = validIds(ids);
    if (valid.length === 0) return [];
    return (await TcgIllustrationFileModel.find({ guildId, _id: { $in: valid } }, FILE_META).lean<Lean[]>()).map(fileRecord);
  },

  async readFile(guildId, id) {
    if (!isValidObjectId(id)) return null;
    const doc = await TcgIllustrationFileModel.findOne({ guildId, _id: id }).lean<Lean>();
    return doc ? { file: fileRecord(doc), data: Buffer.from(doc.data.buffer ?? doc.data) } : null;
  },

  async removeFiles(guildId, ids) {
    const valid = validIds(ids);
    if (valid.length) await TcgIllustrationFileModel.deleteMany({ guildId, _id: { $in: valid } });
  },

  async insertLot(lot) {
    try {
      return { lot: lotRecord((await TcgIllustrationLotModel.create(lot)).toObject()), created: true };
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      const existing = await TcgIllustrationLotModel.findOne({ guildId: lot.guildId, requestId: lot.requestId }).lean<Lean>();
      return { lot: lotRecord(existing!), created: false };
    }
  },

  async insertItems(items) {
    if (items.length === 0) return;
    const now = new Date();
    try {
      await TcgIllustrationItemModel.insertMany(
        items.map(item => ({ ...item, updatedAt: now })),
        { ordered: false },
      );
    } catch (error) {
      if (!isDuplicate(error) && !onlyDuplicates(error)) throw error;
    }
  },

  async lots(guildId, limit) {
    return (await TcgIllustrationLotModel.find({ guildId }).sort({ createdAt: -1 }).limit(limit).lean<Lean[]>()).map(lotRecord);
  },

  async lot(guildId, lotId) {
    if (!isValidObjectId(lotId)) return null;
    const doc = await TcgIllustrationLotModel.findOne({ guildId, _id: lotId }).lean<Lean>();
    return doc ? lotRecord(doc) : null;
  },

  async markLotCancelled(guildId, lotId, at) {
    if (isValidObjectId(lotId)) await TcgIllustrationLotModel.updateOne({ guildId, _id: lotId, cancelledAt: null }, { $set: { cancelledAt: at } });
  },

  async items(guildId, lotIds) {
    if (lotIds.length === 0) return [];
    return (await TcgIllustrationItemModel.find({ guildId, lotId: { $in: lotIds } }).sort({ _id: 1 }).lean<Lean[]>()).map(itemRecord);
  },

  async item(guildId, itemId) {
    if (!isValidObjectId(itemId)) return null;
    const doc = await TcgIllustrationItemModel.findOne({ guildId, _id: itemId }).lean<Lean>();
    return doc ? itemRecord(doc) : null;
  },

  async memberItems(guildId, memberId) {
    return (await TcgIllustrationItemModel.find({ guildId, memberId }).lean<Lean[]>()).map(itemRecord);
  },

  async updateItem(guildId, itemId, expected, patch) {
    if (!isValidObjectId(itemId)) return null;
    const filter: Lean = { guildId, _id: itemId, status: { $in: expected.statuses } };
    if (expected.attempt !== undefined) filter.attempt = expected.attempt;
    if (expected.submissionId !== undefined) filter.submissionId = expected.submissionId;
    const doc = await TcgIllustrationItemModel.findOneAndUpdate(filter, { $set: { ...patch, updatedAt: new Date() } }, { new: true }).lean<Lean>();
    return doc ? itemRecord(doc) : null;
  },

  async recordAssignedCard(guildId, itemId, card) {
    if (!isValidObjectId(itemId)) return;
    await TcgIllustrationItemModel.updateOne({ guildId, _id: itemId }, { $addToSet: { assignedCards: { cardId: card.cardId, assetId: card.assetId } } });
  },

  async queuedItems(limit) {
    return (await TcgIllustrationItemModel.find({ status: 'queued', submissionId: null }).sort({ updatedAt: 1, _id: 1 }).limit(limit).lean<Lean[]>()).map(itemRecord);
  },

  async claimItems(refs, submissionId) {
    const claimed: TcgIllustrationItemRecord[] = [];
    for (const ref of refs) {
      const doc = await TcgIllustrationItemModel.findOneAndUpdate(
        { _id: ref.itemId, attempt: ref.attempt, status: 'queued', submissionId: null },
        { $set: { status: 'submitted', submissionId, updatedAt: new Date() } },
        { new: true },
      ).lean<Lean>();
      if (doc) claimed.push(itemRecord(doc));
    }
    return claimed;
  },

  async submissionItems(submissionId) {
    return (await TcgIllustrationItemModel.find({ submissionId, status: 'submitted' }).lean<Lean[]>()).map(itemRecord);
  },

  async insertSubmission({ id, ...submission }) {
    await TcgIllustrationSubmissionModel.create({ submissionId: id, ...submission });
  },

  async submissionsDue(now, limit) {
    return (await TcgIllustrationSubmissionModel.find(due(now)).sort({ nextPollAt: 1 }).limit(limit).lean<Lean[]>()).map(submissionRecord);
  },

  async lotSubmissions(guildId, lotId) {
    return (await TcgIllustrationSubmissionModel.find({ guildId, lotId }).lean<Lean[]>()).map(submissionRecord);
  },

  async takeSubmission(id, now, leaseUntil) {
    const doc = await TcgIllustrationSubmissionModel.findOneAndUpdate({ submissionId: id, ...due(now) }, { $set: { leaseUntil } }, { new: true }).lean<Lean>();
    return doc ? submissionRecord(doc) : null;
  },

  async updateSubmission(id, patch, states) {
    const filter: Lean = { submissionId: id };
    if (states) filter.state = { $in: states };
    return (await TcgIllustrationSubmissionModel.updateOne(filter, { $set: patch })).matchedCount > 0;
  },
};
