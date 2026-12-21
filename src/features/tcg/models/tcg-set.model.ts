import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_SET_STATUSES, type TcgSetStatus } from '../tcg.types';
import { TcgOverlaySlotDoc } from './tcg-overlay-slot.model';

@index({ guildId: 1, code: 1 }, { unique: true })
@index({ guildId: 1, sortOrder: 1 })
export class TcgSetDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) code!: string;
  @prop({ required: true }) name!: string;
  @prop({ default: '' }) description!: string;
  @prop({ default: '' }) icon!: string;
  @prop({ required: true }) accentColor!: string;
  @prop({ type: Number, default: null }) boosterPrice!: number | null;
  @prop({ type: String, enum: TCG_SET_STATUSES, default: 'draft' }) status!: TcgSetStatus;
  @prop({ default: 0 }) sortOrder!: number;
  @prop({ type: () => [TcgOverlaySlotDoc], _id: false, default: [] }) overlays!: TcgOverlaySlotDoc[];
}

const TcgSetModel = getModelForClass(TcgSetDoc, { schemaOptions: { collection: 'tcg_sets', timestamps: true } });

export type ITcgSet = DocumentType<TcgSetDoc>;
export default TcgSetModel;
