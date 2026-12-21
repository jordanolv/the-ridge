import TcgUserInventoryModel from '../models/tcg-user-inventory.model';

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

export const TcgInventoryRepository = {
  /** Le reçu est écrit dans la même mise à jour que le booster : un rejeu ne crédite rien. */
  async creditTransitionBooster(guildId: string, userId: string, receipt: string): Promise<void> {
    await TcgUserInventoryModel.updateOne({ guildId, userId }, { $setOnInsert: { guildId, userId } }, { upsert: true }).catch(error => {
      if (!isDuplicateKey(error)) throw error;
    });
    await TcgUserInventoryModel.updateOne({ guildId, userId, receipts: { $ne: receipt } }, { $inc: { transitionBoosters: 1 }, $push: { receipts: receipt } });
  },
};
