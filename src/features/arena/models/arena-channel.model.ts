import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { ArenaChannelLayout, ArenaChannelMode, ArenaChannelPurge, ArenaReplayPost, ArenaTrackerRecord } from '../arena.ports';

@index({ editionId: 1 }, { unique: true })
@index({ deletedAt: 1, archivedAt: 1 })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class ArenaChannelDoc {
  @prop({ required: true }) editionId!: string;
  @prop({ required: true, type: String }) mode!: ArenaChannelMode;
  @prop({ type: String, default: 'channel' }) layout!: ArenaChannelLayout;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: String, default: null }) categoryId!: string | null;
  @prop({ type: String, default: null }) discussionId!: string | null;
  @prop({ type: [Object], default: [] }) replays!: ArenaReplayPost[];
  @prop({ type: Object, default: null }) tracker!: ArenaTrackerRecord | null;
  @prop({ type: [String], default: [] }) posted!: string[];
  @prop({ type: String, default: null }) fallbackReason!: string | null;
  @prop({ default: 0 }) archiveAttempts!: number;
  @prop({ type: Date, default: null }) lostAt!: Date | null;
  @prop({ type: Date, default: null }) archivedAt!: Date | null;
  @prop({ type: Date, default: null }) deletedAt!: Date | null;
  @prop({ type: Object, default: null }) purge!: ArenaChannelPurge | null;
  @prop({ required: true }) createdAt!: Date;
}

const ArenaChannelModel = getModelForClass(ArenaChannelDoc, {
  schemaOptions: { collection: 'kickoff_channels', minimize: false },
});

export type IKickoffChannel = DocumentType<ArenaChannelDoc>;
export default ArenaChannelModel;
