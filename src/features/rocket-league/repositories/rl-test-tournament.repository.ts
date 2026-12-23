import { RlTestTournamentModel } from '../models/rl-tournament.model';
import { RlTestTournamentStore, StoredTournament } from '../rocket-league.types';
import { addParticipantUpdate, byTournamentId, removeParticipantUpdate, slotFields, toStored } from './rl-tournament.repository';

const asTest = (tournament: StoredTournament): StoredTournament => ({ ...tournament, test: true });

export const RlTestTournamentRepository: RlTestTournamentStore = {
  async replace(slot, { fictiveSecondChance, roleId }) {
    await RlTestTournamentModel.deleteMany({});
    const doc = await RlTestTournamentModel.create({ key: slot.key, ...slotFields(slot), fictiveSecondChance, announcementRoleId: roleId });
    return asTest(toStored(doc));
  },

  async findById(id) {
    const doc = await byTournamentId(id, () => RlTestTournamentModel.findById(id).exec());
    return doc ? asTest(toStored(doc)) : null;
  },

  async saveAnnouncement(id, channelId, messageId) {
    await RlTestTournamentModel.updateOne({ _id: id }, { $set: { announcementChannelId: channelId, announcementMessageId: messageId, announcedAt: new Date() } });
  },

  async addParticipant(id, entry, userId) {
    const doc = await byTournamentId(id, () => RlTestTournamentModel.findByIdAndUpdate(id, addParticipantUpdate(entry, userId), { new: true }).exec());
    return doc ? asTest(toStored(doc)) : null;
  },

  async removeParticipant(id, userId) {
    const doc = await byTournamentId(id, () => RlTestTournamentModel.findByIdAndUpdate(id, removeParticipantUpdate(userId), { new: true }).exec());
    return doc ? asTest(toStored(doc)) : null;
  },
};
