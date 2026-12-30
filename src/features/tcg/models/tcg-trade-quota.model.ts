import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1, userId: 1, weekKey: 1 }, { unique: true })
@index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 3600 })
export class TcgTradeQuotaDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) weekKey!: string;
  @prop({ type: () => [String], default: [] }) tradeIds!: string[];
  @prop({ type: () => Date, default: () => new Map() }) reservedAt!: Map<string, Date>;
  @prop({ required: true }) createdAt!: Date;
}

const TcgTradeQuotaModel = getModelForClass(TcgTradeQuotaDoc, { schemaOptions: { collection: 'tcg_trade_quotas' } });

export type ITcgTradeQuota = DocumentType<TcgTradeQuotaDoc>;
export default TcgTradeQuotaModel;
