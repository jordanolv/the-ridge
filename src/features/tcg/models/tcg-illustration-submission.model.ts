import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_ILLUSTRATION_SUBMISSION_STATES, type TcgIllustrationSubmissionState } from '../services/tcg-illustration.store';

export class TcgIllustrationSubmissionItemDoc {
  @prop({ required: true }) itemId!: string;
  @prop({ required: true }) attempt!: number;
}

@index({ state: 1, leaseUntil: 1, nextPollAt: 1 })
@index({ guildId: 1, lotId: 1 })
export class TcgIllustrationSubmissionDoc {
  @prop({ required: true, unique: true }) submissionId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) lotId!: string;
  @prop({ required: true, unique: true }) displayName!: string;
  @prop({ required: true }) model!: string;
  @prop({ required: true }) imageSize!: string;
  @prop({ type: () => [TcgIllustrationSubmissionItemDoc], _id: false, default: [] }) items!: TcgIllustrationSubmissionItemDoc[];
  @prop({ type: String, enum: TCG_ILLUSTRATION_SUBMISSION_STATES, required: true }) state!: TcgIllustrationSubmissionState;
  @prop({ type: String, default: null }) providerName!: string | null;
  @prop({ required: true }) leaseUntil!: Date;
  @prop({ required: true }) nextPollAt!: Date;
  @prop({ default: 0 }) attempts!: number;
  @prop({ default: 0 }) cancelAttempts!: number;
  @prop({ type: String, default: null }) error!: string | null;
}

const TcgIllustrationSubmissionModel = getModelForClass(TcgIllustrationSubmissionDoc, {
  schemaOptions: { collection: 'tcg_illustration_submissions', timestamps: true },
});

export type ITcgIllustrationSubmission = DocumentType<TcgIllustrationSubmissionDoc>;
export default TcgIllustrationSubmissionModel;
