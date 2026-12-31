import ShopRentalModel, { IShopRental } from '../models/shop-rental.model';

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
    const rental = await ShopRentalModel.findOneAndUpdate(
      { userId, itemId },
      [{ $set: {
        variantId: { $literal: variantId ?? null },
        expiresAt: { $add: [{ $max: ['$expiresAt', '$$NOW'] }, days * 86_400_000] },
      } }],
      { upsert: true, new: true },
    );
    return rental.expiresAt;
  }

  static async removeExpired(rental: IShopRental): Promise<boolean> {
    const result = await ShopRentalModel.deleteOne({ _id: rental._id, expiresAt: rental.expiresAt });
    return result.deletedCount > 0;
  }
}
