import OverlaySessionModel from '../models/overlay-session.model';
import type { OverlaySessionRecord, OverlaySessionStore } from '../overlay-member.types';

const FIELDS = 'sessionId discordId name createdAt lastSeenAt expiresAt revokedAt';

export const OverlaySessionRepository: OverlaySessionStore = {
  async create(session) {
    await OverlaySessionModel.create(session);
  },

  async find(sessionId) {
    return OverlaySessionModel.findOne({ sessionId }).select(FIELDS).lean<OverlaySessionRecord>();
  },

  async touch(sessionId, at) {
    await OverlaySessionModel.updateOne({ sessionId }, { $set: { lastSeenAt: at } });
  },

  async revoke(sessionId, at) {
    const result = await OverlaySessionModel.updateOne({ sessionId, revokedAt: null }, { $set: { revokedAt: at } });
    return result.modifiedCount > 0;
  },

  async revokeMember(discordId, at) {
    const active = await OverlaySessionModel.find({ discordId, revokedAt: null }).select('sessionId').lean<{ sessionId: string }[]>();
    if (active.length === 0) return [];
    await OverlaySessionModel.updateMany({ discordId, revokedAt: null }, { $set: { revokedAt: at } });
    return active.map(session => session.sessionId);
  },

  async listActive(now) {
    return OverlaySessionModel.find({ revokedAt: null, expiresAt: { $gt: now } })
      .select(FIELDS)
      .sort({ lastSeenAt: -1 })
      .limit(200)
      .lean<OverlaySessionRecord[]>();
  },
};
