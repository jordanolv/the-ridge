import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import type { TcgPurchaseFailure } from '../tcg.types';

@index({ guildId: 1, userId: 1, requestId: 1 }, { unique: true })
@index({ state: 1, createdAt: 1 })
export class TcgBoosterPurchaseDoc {
  @prop({ required: true, unique: true }) purchaseId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ required: true }) boosterId!: string;
  @prop({ required: true }) boosterName!: string;
  @prop({ required: true }) quantity!: number;
  @prop({ required: true }) unitPrice!: number;
  @prop({ required: true }) total!: number;
  @prop({ required: true }) weekKey!: string;
  @prop({ type: Number, default: null }) weeklyLimit!: number | null;
  @prop({ type: String, default: 'pending' }) state!: 'pending' | 'completed' | 'failed';
  @prop({ type: String, default: null }) failure!: TcgPurchaseFailure | null;
  @prop({ type: Date, default: null }) leaseUntil!: Date | null;
  @prop({ required: true }) createdAt!: Date;
}

const TcgBoosterPurchaseModel = getModelForClass(TcgBoosterPurchaseDoc, { schemaOptions: { collection: 'tcg_booster_purchases' } });

export type ITcgBoosterPurchase = DocumentType<TcgBoosterPurchaseDoc>;
export default TcgBoosterPurchaseModel;
