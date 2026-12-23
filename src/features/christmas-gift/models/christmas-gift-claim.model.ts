import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import { CHRISTMAS_GIFT_GRANT_STEPS, CHRISTMAS_GIFT_TIERS, type ChristmasGiftGrantStep, type ChristmasGiftRewards, type ChristmasGiftTierId } from '../christmas-gift.types';

@index({ guildId: 1, userId: 1, year: 1 }, { unique: true })
@index({ guildId: 1, year: 1 })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class ChristmasGiftClaimDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) year!: number;
  @prop({ required: true, type: String, enum: CHRISTMAS_GIFT_TIERS }) tier!: ChristmasGiftTierId;
  @prop({ required: true, type: Object }) rewards!: ChristmasGiftRewards;
  @prop({ type: [String], enum: CHRISTMAS_GIFT_GRANT_STEPS, default: [] }) grantedSteps!: ChristmasGiftGrantStep[];
  @prop({ required: true }) claimedAt!: Date;
  @prop({ type: Date, default: null }) deliveryLeaseUntil!: Date | null;
  @prop({ type: Date, default: null }) settledAt!: Date | null;
  @prop({ type: Date, default: null }) announcedAt!: Date | null;
}

const ChristmasGiftClaimModel = getModelForClass(ChristmasGiftClaimDoc, {
  schemaOptions: { collection: 'christmas_gift_claims', timestamps: true, minimize: false },
});

export type IChristmasGiftClaim = DocumentType<ChristmasGiftClaimDoc>;
export default ChristmasGiftClaimModel;
