import type { ArenaProfileStore } from '../../../arena.ports';
import KickoffPlayerModel from '../models/kickoff-player.model';
import { readProfile } from '../rocket-league.rules';
import type { KickoffProfile } from '../rocket-league.types';

export const PilotRepository: ArenaProfileStore<KickoffProfile> = {
  async get(userId) {
    const doc = await KickoffPlayerModel.findOne({ userId }).lean();
    if (!doc) return null;
    return { name: doc.name, profile: readProfile(doc), updatedAt: new Date(doc.updatedAt).toISOString() };
  },

  async save(userId, record) {
    await KickoffPlayerModel.updateOne({ userId }, { $set: { name: record.name, stats: record.profile.stats, car: record.profile.car } }, { upsert: true });
  },
};
