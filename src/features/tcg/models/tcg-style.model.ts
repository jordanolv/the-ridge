import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_STYLE_SCOPES, type TcgStyleScope } from '../tcg-style';
import { TCG_CARD_MODES, TCG_RARITIES, type TcgCardMode, type TcgRarity } from '../tcg.types';

@index({ guildId: 1, scope: 1, ownerId: 1, rarity: 1, mode: 1 }, { unique: true })
export class TcgStyleDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: String, enum: TCG_STYLE_SCOPES, required: true }) scope!: TcgStyleScope;
  @prop({ type: String, default: null }) ownerId!: string | null;
  @prop({ type: String, enum: TCG_RARITIES, default: null }) rarity!: TcgRarity | null;
  @prop({ type: String, enum: TCG_CARD_MODES, default: null }) mode!: TcgCardMode | null;
  @prop({ required: true }) css!: string;
}

const TcgStyleModel = getModelForClass(TcgStyleDoc, { schemaOptions: { collection: 'tcg_styles', timestamps: true } });

export type ITcgStyle = DocumentType<TcgStyleDoc>;
export default TcgStyleModel;
