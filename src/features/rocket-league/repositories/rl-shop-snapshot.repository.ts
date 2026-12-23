import { isValidObjectId } from 'mongoose';
import RlShopSnapshotModel, { IRlShopSnapshot } from '../models/rl-shop-snapshot.model';
import { RlShopSnapshotStore, ShopSnapshot } from '../rocket-league.types';

function toSnapshot(doc: IRlShopSnapshot): ShopSnapshot {
  return { id: String(doc._id), day: doc.day, takenAt: doc.takenAt, endsAt: doc.endsAt ?? null, sections: doc.sections ?? [] };
}

export const RlShopSnapshotRepository: RlShopSnapshotStore & { latest(): Promise<ShopSnapshot | null> } = {
  async save(snapshot) {
    return toSnapshot(await RlShopSnapshotModel.create(snapshot));
  },

  async find(id) {
    if (!isValidObjectId(id)) return null;
    const doc = await RlShopSnapshotModel.findById(id).lean<IRlShopSnapshot>();
    return doc ? toSnapshot(doc) : null;
  },

  async latest() {
    const doc = await RlShopSnapshotModel.findOne().sort({ takenAt: -1 }).lean<IRlShopSnapshot>();
    return doc ? toSnapshot(doc) : null;
  },
};
