import { RlTestTournamentModel } from '../models/rl-tournament.model';
import { RlTestTournamentStore, StoredTournament } from '../rocket-league.types';
import { addParticipantUpdate, removeParticipantUpdate, slotFields, toStored } from './rl-tournament.repository';

const asTest = (tournament: StoredTournament): StoredTournament => ({ ...tournament, test: true });

export const RlTestTournamentRepository: RlTestTournamentStore = {
  async replace(slot, fictiveSecondChance) {
    await RlTestTournamentModel.deleteMany({});
    const doc = await RlTestTournamentModel.create({ key: slot.key, ...slotFields(slot), fictiveSecondChance });
    return asTest(toStored(doc));
  },

  async latest() {
    const doc = await RlTestTournamentModel.findOne().sort({ createdAt: -1 });
    return doc ? asTest(toStored(doc)) : null;
  },

  async findById(id) {
    const doc = await RlTestTournamentModel.findById(id).catch(() => null);
    return doc ? asTest(toStored(doc)) : null;
  },

  async saveAnnouncement(id, channelId, messageId) {
    await RlTestTournamentModel.updateOne({ _id: id }, { $set: { announcementChannelId: channelId, announcementMessageId: messageId, announcedAt: new Date() } });
  },

  async addParticipant(id, entry, userId) {
    const doc = await RlTestTournamentModel.findByIdAndUpdate(id, addParticipantUpdate(entry, userId), { new: true }).catch(() => null);
    return doc ? asTest(toStored(doc)) : null;
  },

  async removeParticipant(id, userId) {
    const doc = await RlTestTournamentModel.findByIdAndUpdate(id, removeParticipantUpdate(userId), { new: true }).catch(() => null);
    return doc ? asTest(toStored(doc)) : null;
  },
};
