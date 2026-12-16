import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';

export class RlConfig {
  @prop({ default: false }) enabled!: boolean;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: String, default: null }) roleId!: string | null;
  @prop({ type: () => [String], default: [] }) modes!: string[];
  @prop({ type: () => [Number], default: [] }) teamSizes!: number[];
  @prop({ default: false }) shopEnabled!: boolean;
  @prop({ type: String, default: null }) shopChannelId!: string | null;
  @prop({ type: String, default: null }) lastShopSignature!: string | null;
  @prop({ type: Date, default: null }) lastScheduleFetchAt!: Date | null;
  @prop({ type: String, default: null }) lastScheduleOutcome!: 'synced' | 'fallback' | null;
  @prop({ type: String, default: null }) lastScheduleError!: string | null;
  @prop({ default: 0 }) lastEstimatedAdded!: number;
}

const RlConfigModel = getModelForClass(RlConfig, {
  schemaOptions: { collection: 'rocket_league_config' },
});

export type IRlConfig = DocumentType<RlConfig>;
export default RlConfigModel;
