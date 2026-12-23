import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1, userId: 1, weekKey: 1 }, { unique: true })
export class TcgShopWeekDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) weekKey!: string;
  @prop({ default: 0 }) bought!: number;
  @prop({ type: () => [String], default: [] }) receipts!: string[];
}

const TcgShopWeekModel = getModelForClass(TcgShopWeekDoc, { schemaOptions: { collection: 'tcg_shop_weeks', timestamps: true } });

export type ITcgShopWeek = DocumentType<TcgShopWeekDoc>;
export default TcgShopWeekModel;
