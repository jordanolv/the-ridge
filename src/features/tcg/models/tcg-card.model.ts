import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_DEFAULT_FOCUS_Y, TCG_RARITIES, type TcgRarity } from '../tcg.types';

@index({ guildId: 1, setId: 1, number: 1 }, { unique: true })
@index({ guildId: 1, imageAssetId: 1 })
@index({ guildId: 1, customOverlayAssetId: 1 })
export class TcgCardDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) setId!: string;
  @prop({ required: true }) number!: number;
  @prop({ required: true }) title!: string;
  @prop({ type: String, default: null }) subtitle!: string | null;
  @prop({ required: true }) categoryLabel!: string;
  @prop({ type: String, enum: TCG_RARITIES, required: true }) rarity!: TcgRarity;
  @prop({ default: false }) fullArt!: boolean;
  @prop({ default: '' }) flavorText!: string;
  @prop({ type: String, default: null }) quote!: string | null;
  @prop({ type: String, default: null }) accentColor!: string | null;
  @prop({ type: String, default: null }) artistCredit!: string | null;
  @prop({ type: String, default: null }) imageAssetId!: string | null;
  @prop({ default: TCG_DEFAULT_FOCUS_Y }) imageFocusY!: number;
  @prop({ type: String, default: null }) customOverlayAssetId!: string | null;
  @prop({ default: false }) customOverlayHidesText!: boolean;
}

const TcgCardModel = getModelForClass(TcgCardDoc, { schemaOptions: { collection: 'tcg_cards', timestamps: true } });

export type ITcgCard = DocumentType<TcgCardDoc>;
export default TcgCardModel;
