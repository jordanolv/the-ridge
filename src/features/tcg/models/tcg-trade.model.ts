import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import type { TcgTradeStatus } from '../tcg.types';

@index({ guildId: 1, fromUserId: 1, requestId: 1 }, { unique: true })
@index({ guildId: 1, fromUserId: 1, status: 1, createdAt: 1 })
@index({ guildId: 1, toUserId: 1, status: 1 })
@index({ status: 1, expiresAt: 1 })
@index({ guildId: 1, createdAt: -1 })
export class TcgTradeDoc {
  @prop({ required: true, unique: true }) tradeId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) fromUserId!: string;
  @prop({ required: true }) toUserId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ type: () => [String], default: [] }) offered!: string[];
  @prop({ type: () => [String], default: [] }) requested!: string[];
  @prop({ type: String, required: true }) status!: TcgTradeStatus;
  @prop({ type: String, default: null }) failure!: string | null;
  @prop({ type: String, default: null }) parentTradeId!: string | null;
  @prop({ required: true }) createdAt!: Date;
  @prop({ required: true }) expiresAt!: Date;
  @prop({ type: Date, default: null }) resolvedAt!: Date | null;
  @prop({ type: Date, default: null }) leaseUntil!: Date | null;
  @prop({ type: String, default: null }) weekKey!: string | null;
}

const TcgTradeModel = getModelForClass(TcgTradeDoc, { schemaOptions: { collection: 'tcg_trades' } });

export type ITcgTrade = DocumentType<TcgTradeDoc>;
export default TcgTradeModel;
