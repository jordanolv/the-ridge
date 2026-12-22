import TcgStyleModel, { type TcgStyleDoc } from '../models/tcg-style.model';
import type { TcgStyleStore } from '../services/tcg-catalog.service';

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

export const TcgStyleRepository: TcgStyleStore = {
  async list(guildId) {
    const docs = await TcgStyleModel.find({ guildId }).sort({ scope: 1, ownerId: 1, rarity: 1, mode: 1 }).lean<(TcgStyleDoc & { updatedAt?: Date })[]>();
    return docs.map(doc => ({
      scope: doc.scope,
      ownerId: doc.ownerId ?? null,
      rarity: doc.rarity ?? null,
      mode: doc.mode ?? null,
      css: doc.css,
      updatedAt: (doc.updatedAt ?? new Date(0)).toISOString(),
    }));
  },

  async save(guildId, { scope, ownerId, rarity, mode, css }) {
    const slot = { guildId, scope, ownerId, rarity, mode };
    if (css === null) {
      await TcgStyleModel.deleteOne(slot);
      return;
    }
    try {
      await TcgStyleModel.updateOne(slot, { $set: { css } }, { upsert: true });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      await TcgStyleModel.updateOne(slot, { $set: { css } });
    }
  },

  async removeCard(guildId, cardId) {
    await TcgStyleModel.deleteMany({ guildId, scope: 'card', ownerId: cardId });
  },
};
