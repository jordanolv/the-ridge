import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';
import { DEFAULT_PODIUM_MIN_WINS, DEFAULT_PODIUM_REWARDS, DEFAULT_SHOP_POST_TIME } from '../rocket-league.constants';
import type { RankGroupId } from '../rl-ranks.types';

export const RL_CONFIG_KEY = 'rocket-league';

class RlPodiumRewards {
  @prop({ type: () => [Number], default: () => [...DEFAULT_PODIUM_REWARDS.wins] }) wins!: number[];
  @prop({ type: () => [Number], default: () => [...DEFAULT_PODIUM_REWARDS.mmr] }) mmr!: number[];
  @prop({ type: () => [Number], default: () => [...DEFAULT_PODIUM_REWARDS.mvp] }) mvp!: number[];
}

class RlRankRole {
  @prop({ required: true, type: String }) group!: RankGroupId;
  @prop({ required: true }) roleId!: string;
}

export class RlConfig {
  @prop({ required: true, unique: true, default: RL_CONFIG_KEY }) key!: string;
  @prop({ default: false }) enabled!: boolean;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: String, default: null }) roleId!: string | null;
  @prop({ type: () => [String], default: [] }) modes!: string[];
  @prop({ type: () => [Number], default: [] }) teamSizes!: number[];
  @prop({ default: false }) shopEnabled!: boolean;
  @prop({ type: String, default: null }) shopChannelId!: string | null;
  @prop({ default: DEFAULT_SHOP_POST_TIME }) shopPostTime!: string;
  @prop({ type: String, default: null }) lastShopPostDay!: string | null;
  @prop({ type: Date, default: null }) shopRetryAfter!: Date | null;
  @prop({ type: Date, default: null }) lastScheduleFetchAt!: Date | null;
  @prop({ type: String, default: null }) lastScheduleSlot!: string | null;
  @prop({ type: String, default: null }) lastScheduleOutcome!: 'synced' | 'fallback' | null;
  @prop({ type: String, default: null }) lastScheduleError!: string | null;
  @prop({ default: 0 }) lastEstimatedAdded!: number;
  @prop({ type: Date, default: null }) announcementExpirySince!: Date | null;
  @prop({ default: false }) podiumEnabled!: boolean;
  @prop({ type: String, default: null }) podiumChannelId!: string | null;
  @prop({ default: DEFAULT_PODIUM_MIN_WINS }) podiumMinWins!: number;
  @prop({ type: () => RlPodiumRewards, _id: false, default: () => ({}) }) podiumRewards!: RlPodiumRewards;
  @prop({ default: false }) rankRolesEnabled!: boolean;
  @prop({ type: () => [RlRankRole], _id: false, default: [] }) rankRoles!: RlRankRole[];
  @prop({ type: String, default: null }) lastRankRolesDay!: string | null;
  @prop({ type: Date, default: null }) rankRolesSyncedAt!: Date | null;
  @prop({ default: 0 }) rankRolesChanged!: number;
  @prop({ type: String, default: null }) rankRolesProblem!: string | null;
}

const RlConfigModel = getModelForClass(RlConfig, {
  schemaOptions: { collection: 'rocket_league_config' },
});

export type IRlConfig = DocumentType<RlConfig>;
export default RlConfigModel;
