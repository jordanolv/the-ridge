import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { KickoffChannelMode, KickoffTrackerRecord } from '../kickoff.ports';

@index({ editionId: 1 }, { unique: true })
@index({ deletedAt: 1, archivedAt: 1 })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class KickoffChannelDoc {
  @prop({ required: true }) editionId!: string;
  @prop({ required: true, type: String }) mode!: KickoffChannelMode;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: Object, default: null }) tracker!: KickoffTrackerRecord | null;
  @prop({ type: [String], default: [] }) posted!: string[];
  @prop({ type: String, default: null }) fallbackReason!: string | null;
  @prop({ default: 0 }) archiveAttempts!: number;
  @prop({ type: Date, default: null }) lostAt!: Date | null;
  @prop({ type: Date, default: null }) archivedAt!: Date | null;
  @prop({ type: Date, default: null }) deletedAt!: Date | null;
  @prop({ required: true }) createdAt!: Date;
}

const KickoffChannelModel = getModelForClass(KickoffChannelDoc, {
  schemaOptions: { collection: 'kickoff_channels', minimize: false },
});

export type IKickoffChannel = DocumentType<KickoffChannelDoc>;
export default KickoffChannelModel;
