import RlLinkModel, { IRlLink, RlSnapshotDoc } from '../models/rl-link.model';
import { LinkOutcome, PlayerSnapshot, RlLink, RlLinkStore } from '../rl-ranks.types';

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

export function toSnapshot(doc: RlSnapshotDoc | null | undefined): PlayerSnapshot | null {
  if (!doc?.takenAt) return null;
  return {
    takenAt: seconds(doc.takenAt),
    wins: doc.wins ?? null,
    mvps: doc.mvps ?? null,
    ranks: (doc.ranks ?? []).map((r) => ({
      playlist: r.playlist, tier: r.tier, division: r.division, mmr: r.mmr, matches: r.matches ?? 0, winStreak: r.winStreak ?? 0,
    })),
  };
}

export const toSnapshotDoc = (snapshot: PlayerSnapshot) => ({ ...snapshot, takenAt: new Date(snapshot.takenAt * 1000) });

function toLink(doc: IRlLink): RlLink {
  return {
    discordId: doc.discordId, accountId: doc.accountId, epicName: doc.epicName, linkedAt: seconds(doc.linkedAt), baseline: toSnapshot(doc.baseline),
  };
}

export const RlLinkRepository: RlLinkStore = {
  async findByDiscordId(discordId) {
    const doc = await RlLinkModel.findOne({ discordId });
    return doc ? toLink(doc) : null;
  },

  async findAll() {
    return (await RlLinkModel.find().sort({ linkedAt: 1 })).map(toLink);
  },

  async link(link): Promise<LinkOutcome> {
    const owner = await RlLinkModel.findOne({ accountId: link.accountId }, { discordId: 1 });
    if (owner && owner.discordId !== link.discordId) return 'taken';
    try {
      await RlLinkModel.updateOne(
        { discordId: link.discordId },
        [{
          $set: {
            baseline: { $cond: [{ $eq: ['$accountId', { $literal: link.accountId }] }, '$baseline', null] },
            accountId: { $literal: link.accountId },
            epicName: { $literal: link.epicName },
            linkedAt: new Date(link.linkedAt * 1000),
          },
        }],
        { upsert: true },
      );
      return 'linked';
    } catch (error) {
      if (isDuplicateKey(error)) return 'taken';
      throw error;
    }
  },

  async unlink(discordId) {
    const doc = await RlLinkModel.findOneAndDelete({ discordId });
    return doc ? toLink(doc) : null;
  },

  async saveBaseline(discordId, accountId, snapshot) {
    await RlLinkModel.updateOne({ discordId, accountId }, { $set: { baseline: toSnapshotDoc(snapshot) } });
  },
};
