import { Announcement, ShopAnnouncement, State } from '../models/shop-announcement.model';

export const INITIAL_KEYS = ['role-color', 'pack-sentier', 'pack-falaise', 'pack-sommet', 'profile-theme', 'card-theme-2026'];
const stale = (now: Date) => new Date(now.getTime() - 5 * 60_000);

export const shopAnnouncements = {
  async claim(guildId: string, now: Date): Promise<string[] | null> {
    await State.updateOne({ _id: guildId }, { $setOnInsert: { announcedItemKeys: INITIAL_KEYS } }, { upsert: true });
    const state = await State.findOneAndUpdate(
      { _id: guildId, $or: [{ claimedAt: null }, { claimedAt: { $lte: stale(now) } }] },
      { $set: { claimedAt: now } },
    ).lean();
    if (!state) return null;
    // Un arrêt entre l'enregistrement du message et la mise à jour de l'état laisse une preuve d'envoi.
    const posted = await Announcement.distinct('itemKeys', { guildId });
    return [...new Set([...state.announcedItemKeys, ...posted])];
  },

  async record(message: ShopAnnouncement) {
    await Announcement.updateOne({ messageId: message.messageId }, { $setOnInsert: message }, { upsert: true });
  },

  async finish(guildId: string, claimedAt: Date, keys: string[]) {
    await State.updateOne({ _id: guildId, claimedAt }, {
      $addToSet: { announcedItemKeys: { $each: keys } }, $unset: { claimedAt: 1 },
    });
  },

  async due(guildId: string, now: Date): Promise<ShopAnnouncement[]> {
    return Announcement.find({ guildId, deletedAt: null, expiresAt: { $lte: now } }).lean();
  },

  async claimDeletion(messageId: string, now: Date) {
    const result = await Announcement.updateOne({
      messageId, deletedAt: null, expiresAt: { $lte: now },
      $or: [{ deletionClaimedAt: null }, { deletionClaimedAt: { $lte: stale(now) } }],
    }, { $set: { deletionClaimedAt: now } });
    return result.modifiedCount === 1;
  },

  async finishDeletion(messageId: string, deletionClaimedAt: Date, done: boolean) {
    await Announcement.updateOne({ messageId, deletionClaimedAt }, {
      $unset: { deletionClaimedAt: 1 }, ...(done && { $set: { deletedAt: deletionClaimedAt } }),
    });
  },
};
