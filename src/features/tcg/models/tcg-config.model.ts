import { getModelForClass, prop, type DocumentType } from '@typegoose/typegoose';
import { TcgOverlaySlotDoc } from './tcg-overlay-slot.model';

export const TCG_CONFIG_DEFAULTS = {
  enabled: false,
  boosterPrice: 25,
  cardsPerBooster: 5,
  weeklyTradeLimit: 0,
  fragmentsPerBooster: 20,
  shopWeeklyLimit: null,
} as const;

export class TcgConfigDoc {
  @prop({ required: true, unique: true }) guildId!: string;
  @prop({ default: TCG_CONFIG_DEFAULTS.enabled }) enabled!: boolean;
  @prop({ type: Date, default: null }) transitionDoneAt!: Date | null;
  @prop({ default: TCG_CONFIG_DEFAULTS.boosterPrice }) boosterPrice!: number;
  @prop({ default: TCG_CONFIG_DEFAULTS.cardsPerBooster }) cardsPerBooster!: number;
  @prop({ default: TCG_CONFIG_DEFAULTS.weeklyTradeLimit }) weeklyTradeLimit!: number;
  @prop({ default: TCG_CONFIG_DEFAULTS.fragmentsPerBooster }) fragmentsPerBooster!: number;
  @prop({ type: Number, default: TCG_CONFIG_DEFAULTS.shopWeeklyLimit }) shopWeeklyLimit!: number | null;
  @prop({ type: () => [TcgOverlaySlotDoc], _id: false, default: [] }) overlays!: TcgOverlaySlotDoc[];
}

const TcgConfigModel = getModelForClass(TcgConfigDoc, { schemaOptions: { collection: 'tcg_config', timestamps: true } });

export type ITcgConfig = DocumentType<TcgConfigDoc>;
export default TcgConfigModel;
