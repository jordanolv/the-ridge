import type { BagSlot } from '../inventory.types';
import ActivityInventoryLayoutModel from '../models/activity-inventory-layout.model';

export const ActivityInventoryLayoutRepository = {
  async read(userId: string): Promise<BagSlot[]> {
    const doc = await ActivityInventoryLayoutModel.findOne({ userId }).lean();
    return (doc?.slots ?? []).map(slot => slot || null);
  },

  async write(userId: string, slots: BagSlot[]): Promise<void> {
    await ActivityInventoryLayoutModel.updateOne(
      { userId },
      { $set: { slots: slots.map(slot => slot ?? '') } },
      { upsert: true },
    );
  },
};
