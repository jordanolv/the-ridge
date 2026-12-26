import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { Schema } from 'mongoose';
import { TCG_ILLUSTRATION_LOT_KINDS, type TcgIllustrationEstimate, type TcgIllustrationLotKind, type TcgIllustrationPlan } from '../tcg-illustration.types';

@index({ guildId: 1, requestId: 1 }, { unique: true })
@index({ guildId: 1, createdAt: -1 })
export class TcgIllustrationLotDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ type: String, enum: TCG_ILLUSTRATION_LOT_KINDS, required: true }) kind!: TcgIllustrationLotKind;
  @prop({ type: Schema.Types.Mixed, required: true }) plan!: TcgIllustrationPlan;
  @prop({ type: Schema.Types.Mixed, required: true }) estimate!: TcgIllustrationEstimate;
  @prop({ required: true }) createdBy!: string;
  @prop({ required: true }) createdAt!: Date;
  @prop({ type: Date, default: null }) cancelledAt!: Date | null;
}

const TcgIllustrationLotModel = getModelForClass(TcgIllustrationLotDoc, { schemaOptions: { collection: 'tcg_illustration_lots' } });

export type ITcgIllustrationLot = DocumentType<TcgIllustrationLotDoc>;
export default TcgIllustrationLotModel;
