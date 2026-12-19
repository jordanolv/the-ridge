import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

const RETENTION_SECONDS = 30 * 24 * 3600;

export class PackOpeningCardDoc {
  @prop({ required: true }) mountainId!: string;
  @prop({ required: true }) rarity!: string;
  @prop({ required: true }) isDuplicate!: boolean;
  @prop({ default: 0 }) fragmentsGained!: number;
  @prop({ default: 0 }) expeditionsAwarded!: number;
}

@index({ openingId: 1 }, { unique: true })
@index({ userId: 1, requestId: 1 }, { unique: true })
@index({ state: 1, createdAt: 1 })
@index({ state: 1, refusal: 1, nextRecoveryCheckAt: 1 })
@index({ publishStatus: 1, publishDeadlineAt: 1 })
@index({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS })
export class ActivityPackOpeningDoc {
  @prop({ required: true }) openingId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ required: true }) tier!: string;
  @prop({ required: true }) state!: string;
  @prop({ type: String, default: null }) refusal!: string | null;
  @prop({ type: () => [PackOpeningCardDoc], _id: false, default: [] }) cards!: PackOpeningCardDoc[];
  @prop({ required: true }) createdAt!: Date;

  @prop({ type: String, default: null }) publishStatus!: string | null;
  @prop({ type: Date, default: null }) publishDeadlineAt!: Date | null;
  @prop({ type: Date, default: null }) revealedAt!: Date | null;
  @prop({ default: 0 }) publishAttempts!: number;
  @prop({ type: Date, default: null }) publishLeaseUntil!: Date | null;
  @prop({ type: Date, default: null }) nextAttemptAt!: Date | null;
  @prop({ type: String, default: null }) publishChannelId!: string | null;
  @prop({ type: String, default: null }) publishedMessageId!: string | null;
  @prop({ type: String, default: null }) publishError!: string | null;
  @prop({ default: 0 }) recoveryChecks?: number;
  @prop({ type: Date, default: null }) nextRecoveryCheckAt?: Date | null;
}

const ActivityPackOpeningModel = getModelForClass(ActivityPackOpeningDoc, {
  schemaOptions: { collection: 'activity_pack_openings' },
});

export type IActivityPackOpening = DocumentType<ActivityPackOpeningDoc>;
export default ActivityPackOpeningModel;
