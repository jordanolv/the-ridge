import ShopRentalModel, { IShopRental } from '../models/shop-rental.model';
import { nextExpiry } from '../services/rental-expiry';

export class ShopRentalRepository {
  static async findExpired(now = new Date()): Promise<IShopRental[]> {
    return ShopRentalModel.find({ expiresAt: { $lte: now } });
  }

  static async activeOf(userId: string, now = new Date()): Promise<IShopRental[]> {
    return ShopRentalModel.find({ userId, expiresAt: { $gt: now } }).sort({ expiresAt: 1 });
  }

  static async findActive(userId: string, itemId: string, now = new Date()): Promise<IShopRental | null> {
    return ShopRentalModel.findOne({ userId, itemId, expiresAt: { $gt: now } });
  }

  static async updateVariant(userId: string, itemId: string, variantId: string, now = new Date()): Promise<boolean> {
    const result = await ShopRentalModel.updateOne(
      { userId, itemId, expiresAt: { $gt: now } },
      { $set: { variantId } },
    );
    return result.matchedCount > 0;
  }

  static async extend(userId: string, itemId: string, variantId: string | undefined, days: number): Promise<Date> {
    const current = await ShopRentalModel.findOne({ userId, itemId });
    const expiresAt = nextExpiry(current?.expiresAt, new Date(), days);
    await ShopRentalModel.updateOne(
      { userId, itemId },
      { $set: { variantId, expiresAt } },
      { upsert: true },
    );
    return expiresAt;
  }

  static async remove(userId: string, itemId: string): Promise<void> {
    await ShopRentalModel.deleteOne({ userId, itemId });
  }
}
