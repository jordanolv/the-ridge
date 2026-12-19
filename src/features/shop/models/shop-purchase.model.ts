import { DocumentType, getModelForClass, index, prop } from '@typegoose/typegoose';

const RETENTION_SECONDS = 7 * 24 * 3600;

@index({ userId: 1, requestId: 1 }, { unique: true })
@index({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS })
export class ShopPurchaseDoc {
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ required: true }) itemId!: string;
  @prop({ type: String, default: null }) variantId!: string | null;
  @prop({ required: true }) quantity!: number;
  @prop({ required: true }) total!: number;
  @prop({ required: true }) state!: string;
  @prop({ type: String, default: null }) failureReason!: string | null;
  @prop({ type: Date, default: null }) expiresAt!: Date | null;
  @prop({ required: true }) createdAt!: Date;
}

const ShopPurchaseModel = getModelForClass(ShopPurchaseDoc, {
  schemaOptions: { collection: 'shop_purchases' },
});

export type IShopPurchase = DocumentType<ShopPurchaseDoc>;
export default ShopPurchaseModel;
