import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_BOOSTER_KINDS, TCG_BOOSTER_STATUSES, TCG_RARITIES, type TcgBoosterKind, type TcgBoosterStatus, type TcgRarity } from '../tcg.types';

export class TcgRarityWeightDoc {
  @prop({ type: String, enum: TCG_RARITIES, required: true }) rarity!: TcgRarity;
  @prop({ required: true }) weight!: number;
}

export class TcgBoosterSlotDoc {
  @prop({ type: () => [TcgRarityWeightDoc], _id: false, default: [] }) weights!: TcgRarityWeightDoc[];
}

@index({ guildId: 1, sortOrder: 1 })
export class TcgBoosterDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) name!: string;
  @prop({ default: '' }) description!: string;
  @prop({ default: '' }) icon!: string;
  @prop({ required: true }) accentColor!: string;
  @prop({ type: String, enum: TCG_BOOSTER_KINDS, default: 'standard' }) kind!: TcgBoosterKind;
  @prop({ type: String, enum: TCG_BOOSTER_STATUSES, default: 'draft' }) status!: TcgBoosterStatus;
  @prop({ default: false }) featured!: boolean;
  @prop({ type: () => [String], default: [] }) setIds!: string[];
  @prop({ type: Number, default: null }) price!: number | null;
  @prop({ default: 0 }) sortOrder!: number;
  @prop({ type: () => [TcgBoosterSlotDoc], _id: false, default: [] }) slots!: TcgBoosterSlotDoc[];
}

const TcgBoosterModel = getModelForClass(TcgBoosterDoc, { schemaOptions: { collection: 'tcg_boosters', timestamps: true } });

export type ITcgBooster = DocumentType<TcgBoosterDoc>;
export default TcgBoosterModel;
