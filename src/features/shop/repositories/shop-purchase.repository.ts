import ShopPurchaseModel from '../models/shop-purchase.model';

export type ShopPurchaseState = 'pending' | 'completed' | 'failed';

export interface ShopPurchaseRecord {
  userId: string;
  requestId: string;
  itemId: string;
  variantId: string | null;
  quantity: number;
  total: number;
  state: ShopPurchaseState;
  failureReason: string | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface NewShopPurchase {
  userId: string;
  requestId: string;
  itemId: string;
  variantId: string | null;
  quantity: number;
  total: number;
  createdAt: Date;
}

export interface ShopPurchaseStore {
  reserve(entry: NewShopPurchase): Promise<ShopPurchaseRecord | null>;
  find(userId: string, requestId: string): Promise<ShopPurchaseRecord | null>;
  complete(userId: string, requestId: string, expiresAt: Date | null): Promise<void>;
  fail(userId: string, requestId: string, reason: string): Promise<void>;
}

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

function toRecord(doc: {
  userId: string;
  requestId: string;
  itemId: string;
  variantId?: string | null;
  quantity: number;
  total: number;
  state: string;
  failureReason?: string | null;
  expiresAt?: Date | null;
  createdAt: Date;
}): ShopPurchaseRecord {
  return {
    userId: doc.userId,
    requestId: doc.requestId,
    itemId: doc.itemId,
    variantId: doc.variantId ?? null,
    quantity: doc.quantity,
    total: doc.total,
    state: doc.state as ShopPurchaseState,
    failureReason: doc.failureReason ?? null,
    expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : null,
    createdAt: new Date(doc.createdAt),
  };
}

export class ShopPurchaseRepository {
  static async reserve(entry: NewShopPurchase): Promise<ShopPurchaseRecord | null> {
    try {
      await ShopPurchaseModel.create({
        ...entry,
        state: 'pending',
        failureReason: null,
        expiresAt: null,
      });
      return null;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      return this.find(entry.userId, entry.requestId);
    }
  }

  static async find(userId: string, requestId: string): Promise<ShopPurchaseRecord | null> {
    const doc = await ShopPurchaseModel.findOne({ userId, requestId }).lean();
    return doc ? toRecord(doc) : null;
  }

  static async complete(userId: string, requestId: string, expiresAt: Date | null): Promise<void> {
    await ShopPurchaseModel.updateOne(
      { userId, requestId, state: 'pending' },
      { $set: { state: 'completed', failureReason: null, expiresAt } },
    );
  }

  static async fail(userId: string, requestId: string, reason: string): Promise<void> {
    await ShopPurchaseModel.updateOne(
      { userId, requestId, state: 'pending' },
      { $set: { state: 'failed', failureReason: reason } },
    );
  }
}
