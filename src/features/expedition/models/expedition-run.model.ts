import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { EXPEDITION_CATEGORIES, EXPEDITION_RARITIES, type ExpeditionCancelReason, type ExpeditionCategory, type ExpeditionPublishStatus, type ExpeditionRunStatus, type MountainRarity } from '../expedition.types';

export class ExpeditionDrawDoc {
  @prop({ required: true }) mountainId!: string;
  @prop({ type: String, enum: EXPEDITION_RARITIES, required: true }) rarity!: MountainRarity;
  @prop({ required: true }) isNew!: boolean;
  @prop({ required: true }) fragments!: number;
  @prop({ required: true }) booster!: boolean;
}

@index({ activeKey: 1 }, { unique: true, partialFilterExpression: { activeKey: { $type: 'string' } } })
@index({ status: 1, endsAt: 1 })
@index({ status: 1, startedAt: 1 })
@index({ paidAt: 1, paymentLogged: 1 }, { partialFilterExpression: { paymentLogged: false } })
@index({ publishStatus: 1, nextAttemptAt: 1 })
@index({ guildId: 1, userId: 1, startedAt: -1 })
export class ExpeditionRunDoc {
  @prop({ required: true, unique: true }) runId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  /** `<guildId>:<userId>` tant que l'expédition n'est pas rentrée : l'index unique n'en laisse qu'une par membre. */
  @prop({ type: String, default: null }) activeKey!: string | null;
  @prop({ type: String, enum: EXPEDITION_CATEGORIES, required: true }) category!: ExpeditionCategory;
  @prop({ required: true }) startedAt!: Date;
  @prop({ required: true }) endsAt!: Date;
  @prop({ type: () => ExpeditionDrawDoc, _id: false, required: true }) draw!: ExpeditionDrawDoc;
  @prop({ type: String, required: true }) status!: ExpeditionRunStatus;
  @prop({ default: 0 }) price!: number;
  @prop({ type: Date, default: null }) paidAt!: Date | null;
  @prop({ default: false }) paymentLogged!: boolean;
  @prop({ type: String, default: null }) cancelReason!: ExpeditionCancelReason | null;
  @prop({ type: Date, default: null }) cancelledAt!: Date | null;
  @prop({ type: Boolean, default: null }) arrivedNew!: boolean | null;
  @prop({ type: Date, default: null }) settledAt!: Date | null;
  @prop({ type: String, default: null }) publishStatus!: ExpeditionPublishStatus | null;
  @prop({ default: 0 }) publishAttempts!: number;
  @prop({ type: Date, default: null }) publishLeaseUntil!: Date | null;
  @prop({ type: Date, default: null }) firstPublishAttemptAt!: Date | null;
  @prop({ default: false }) publishReachedDiscord!: boolean;
  @prop({ type: Date, default: null }) nextAttemptAt!: Date | null;
  @prop({ type: String, default: null }) publishChannelId!: string | null;
  @prop({ type: String, default: null }) publishedMessageId!: string | null;
  @prop({ type: String, default: null }) publishError!: string | null;
}

const ExpeditionRunModel = getModelForClass(ExpeditionRunDoc, { schemaOptions: { collection: 'expedition_runs' } });

export type IExpeditionRun = DocumentType<ExpeditionRunDoc>;
export default ExpeditionRunModel;
