import RlTournamentModel, { IRlTournament } from '../models/rl-tournament.model';
import { RlTournamentStore, StoredTournament, TournamentSlot } from '../rocket-league.types';

const toDate = (epochS: number) => new Date(epochS * 1000);
const toEpoch = (date: Date) => Math.floor(date.getTime() / 1000);
const toEpochOrNull = (date: Date | null | undefined) => (date ? toEpoch(date) : null);

function toStored(doc: IRlTournament): StoredTournament {
  return {
    id: String(doc._id),
    key: doc.key,
    startTime: toEpoch(doc.startsAt),
    title: doc.title,
    mode: doc.mode,
    teamSize: doc.teamSize,
    secondChanceTime: toEpochOrNull(doc.secondChanceAt),
    estimated: doc.estimated,
    participants: [...(doc.participants ?? [])],
    announcementChannelId: doc.announcementChannelId ?? null,
    announcementMessageId: doc.announcementMessageId ?? null,
    announcedAt: toEpochOrNull(doc.announcedAt),
    remindedAt: toEpochOrNull(doc.remindedAt),
  };
}

const slotFields = (slot: TournamentSlot) => ({
  startsAt: toDate(slot.startTime),
  title: slot.title,
  mode: slot.mode,
  teamSize: slot.teamSize,
  secondChanceAt: slot.secondChanceTime === null ? null : toDate(slot.secondChanceTime),
});

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

export const RlTournamentRepository: RlTournamentStore & { findUpcoming(fromS: number, limit: number): Promise<StoredTournament[]>; knownModes(): Promise<string[]> } = {
  async upsertObserved(slots) {
    if (slots.length === 0) return;
    await RlTournamentModel.bulkWrite(slots.map((slot) => ({
      updateOne: {
        filter: { key: slot.key },
        update: { $set: { ...slotFields(slot), estimated: false }, $setOnInsert: { key: slot.key } },
        upsert: true,
      },
    })), { ordered: false });
  },

  async insertEstimated(slots) {
    if (slots.length === 0) return 0;
    const result = await RlTournamentModel.bulkWrite(slots.map((slot) => ({
      updateOne: {
        filter: { key: slot.key },
        update: { $setOnInsert: { key: slot.key, ...slotFields(slot), estimated: true } },
        upsert: true,
      },
    })), { ordered: false }).catch((error) => {
      if (isDuplicateKey(error)) return null;
      throw error;
    });
    return result?.upsertedCount ?? 0;
  },

  async findBetween(fromS, toS, filter = {}) {
    const query: Record<string, unknown> = { startsAt: { $gte: toDate(fromS), $lte: toDate(toS) } };
    if (filter.estimated !== undefined) query.estimated = filter.estimated;
    return (await RlTournamentModel.find(query).sort({ startsAt: 1 })).map(toStored);
  },

  async findUpcoming(fromS, limit) {
    return (await RlTournamentModel.find({ startsAt: { $gte: toDate(fromS) } }).sort({ startsAt: 1 }).limit(limit)).map(toStored);
  },

  async knownModes() {
    return (await RlTournamentModel.distinct('mode')).map(String);
  },

  async observedCoverageEnd() {
    const last = await RlTournamentModel.findOne({ estimated: false }).sort({ startsAt: -1 });
    return last ? toEpoch(last.startsAt) : null;
  },

  async deleteUnconfirmedEstimates(fromS, toS, keepKeys) {
    await RlTournamentModel.deleteMany({
      estimated: true,
      announcedAt: null,
      key: { $nin: keepKeys },
      startsAt: { $gte: toDate(fromS), $lte: toDate(toS) },
    });
  },

  async findById(id) {
    const doc = await RlTournamentModel.findById(id).catch(() => null);
    return doc ? toStored(doc) : null;
  },

  async claimAnnouncement(id, nowS) {
    return (await RlTournamentModel.updateOne({ _id: id, announcedAt: null }, { $set: { announcedAt: toDate(nowS) } })).modifiedCount === 1;
  },

  async saveAnnouncement(id, channelId, messageId) {
    await RlTournamentModel.updateOne({ _id: id }, { $set: { announcementChannelId: channelId, announcementMessageId: messageId } });
  },

  async releaseAnnouncement(id) {
    await RlTournamentModel.updateOne({ _id: id, announcementMessageId: null }, { $set: { announcedAt: null } });
  },

  async claimReminder(id, nowS) {
    return (await RlTournamentModel.updateOne({ _id: id, remindedAt: null }, { $set: { remindedAt: toDate(nowS) } })).modifiedCount === 1;
  },

  async releaseReminder(id) {
    await RlTournamentModel.updateOne({ _id: id }, { $set: { remindedAt: null } });
  },

  async addParticipant(id, userId) {
    const doc = await RlTournamentModel.findByIdAndUpdate(id, { $addToSet: { participants: userId } }, { new: true }).catch(() => null);
    return doc ? toStored(doc) : null;
  },

  async removeParticipant(id, userId) {
    const doc = await RlTournamentModel.findByIdAndUpdate(id, { $pull: { participants: userId } }, { new: true }).catch(() => null);
    return doc ? toStored(doc) : null;
  },
};
