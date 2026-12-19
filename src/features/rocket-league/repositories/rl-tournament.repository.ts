import RlTournamentModel, { IRlTournament } from '../models/rl-tournament.model';
import { PostedAnnouncement, RlTournamentStore, StoredTournament, TournamentEntry, TournamentSlot } from '../rocket-league.types';

export const toDate = (epochS: number) => new Date(epochS * 1000);
const toEpoch = (date: Date) => Math.floor(date.getTime() / 1000);
const toEpochOrNull = (date: Date | null | undefined) => (date ? toEpoch(date) : null);

export function toStored(doc: IRlTournament): StoredTournament {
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
    secondChanceParticipants: [...(doc.secondChanceParticipants ?? [])],
    announcementChannelId: doc.announcementChannelId ?? null,
    announcementMessageId: doc.announcementMessageId ?? null,
    announcementRoleId: doc.announcementRoleId ?? null,
    announcedAt: toEpochOrNull(doc.announcedAt),
    ...(doc.announcementDeletedAt ? { announcementDeleted: true } : {}),
    ...(doc.fictiveSecondChance ? { fictiveSecondChance: true } : {}),
  };
}

export const slotFields = (slot: TournamentSlot) => ({
  startsAt: toDate(slot.startTime),
  title: slot.title,
  mode: slot.mode,
  teamSize: slot.teamSize,
  secondChanceAt: slot.secondChanceTime === null ? null : toDate(slot.secondChanceTime),
});

const PARTICIPANTS_FIELD: Record<TournamentEntry, 'participants' | 'secondChanceParticipants'> = {
  main: 'participants',
  secondChance: 'secondChanceParticipants',
};

export const addParticipantUpdate = (entry: TournamentEntry, userId: string) => ({ $addToSet: { [PARTICIPANTS_FIELD[entry]]: userId } });
export const removeParticipantUpdate = (userId: string) => ({ $pull: { participants: userId, secondChanceParticipants: userId } });

const freeDeletionClaim = (staleClaimS: number) => ({
  announcementDeletedAt: null,
  $or: [{ announcementDeletionClaimedAt: null }, { announcementDeletionClaimedAt: { $lte: toDate(staleClaimS) } }],
});

export const startedAnnouncementsQuery = (started: { fromS: number; toS: number }, staleClaimS: number) => ({
  startsAt: { $gte: toDate(started.fromS), $lte: toDate(started.toS) },
  announcementChannelId: { $ne: null },
  announcementMessageId: { $ne: null },
  ...freeDeletionClaim(staleClaimS),
});

const toPostedAnnouncement = (doc: IRlTournament): PostedAnnouncement => ({
  tournamentId: String(doc._id),
  title: doc.title,
  channelId: doc.announcementChannelId!,
  messageId: doc.announcementMessageId!,
});

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

const TOURNAMENT_ID = /^[a-f0-9]{24}$/i;

export async function byTournamentId<T>(id: string, query: () => Promise<T | null>): Promise<T | null> {
  return TOURNAMENT_ID.test(id) ? query() : null;
}

export const RlTournamentRepository: RlTournamentStore & {
  findUpcoming(fromS: number, limit: number): Promise<StoredTournament[]>;
  findActive(nowS: number, limit: number): Promise<StoredTournament[]>;
  knownModes(): Promise<string[]>;
} = {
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

  async findActive(nowS, limit) {
    const after = toDate(nowS);
    return (await RlTournamentModel.find({
      $or: [{ startsAt: { $gt: after } }, { secondChanceAt: { $gt: after } }],
    }).sort({ startsAt: 1 }).limit(limit)).map(toStored);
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
    const doc = await byTournamentId(id, () => RlTournamentModel.findById(id).exec());
    return doc ? toStored(doc) : null;
  },

  async claimAnnouncement(id, nowS, roleId) {
    const claim = { $set: { announcedAt: toDate(nowS), announcementRoleId: roleId } };
    return (await RlTournamentModel.updateOne({ _id: id, announcedAt: null }, claim)).modifiedCount === 1;
  },

  async saveAnnouncement(id, channelId, messageId) {
    await RlTournamentModel.updateOne({ _id: id }, { $set: { announcementChannelId: channelId, announcementMessageId: messageId } });
  },

  async releaseAnnouncement(id) {
    await RlTournamentModel.updateOne({ _id: id, announcementMessageId: null }, { $set: { announcedAt: null } });
  },

  async findStartedAnnouncements(started, staleClaimS, limit) {
    const docs = await RlTournamentModel.find(startedAnnouncementsQuery(started, staleClaimS)).sort({ startsAt: -1 }).limit(limit);
    return docs.map(toPostedAnnouncement);
  },

  async claimAnnouncementDeletion(id, nowS, staleClaimS) {
    const claim = { $set: { announcementDeletionClaimedAt: toDate(nowS) } };
    return (await RlTournamentModel.updateOne({ _id: id, ...freeDeletionClaim(staleClaimS) }, claim)).modifiedCount === 1;
  },

  async confirmAnnouncementDeletion(id, nowS) {
    await RlTournamentModel.updateOne({ _id: id }, { $set: { announcementDeletedAt: toDate(nowS) } });
  },

  async releaseAnnouncementDeletion(id, claimedAtS) {
    await RlTournamentModel.updateOne({ _id: id, announcementDeletionClaimedAt: toDate(claimedAtS) }, { $set: { announcementDeletionClaimedAt: null } });
  },

  async addParticipant(id, entry, userId) {
    const doc = await byTournamentId(id, () => RlTournamentModel.findByIdAndUpdate(id, addParticipantUpdate(entry, userId), { new: true }).exec());
    return doc ? toStored(doc) : null;
  },

  async removeParticipant(id, userId) {
    const doc = await byTournamentId(id, () => RlTournamentModel.findByIdAndUpdate(id, removeParticipantUpdate(userId), { new: true }).exec());
    return doc ? toStored(doc) : null;
  },
};
