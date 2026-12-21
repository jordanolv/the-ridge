import { prop } from '@typegoose/typegoose';
import { TCG_CARD_MODES, TCG_RARITIES, type TcgCardMode, type TcgRarity } from '../tcg.types';

export class TcgOverlaySlotDoc {
  @prop({ type: String, enum: TCG_RARITIES, required: true }) rarity!: TcgRarity;
  @prop({ type: String, enum: TCG_CARD_MODES, required: true }) mode!: TcgCardMode;
  @prop({ required: true }) assetId!: string;
  @prop({ default: false }) hideText!: boolean;
}
