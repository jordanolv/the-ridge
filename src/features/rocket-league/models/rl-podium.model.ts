import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import type { PodiumCategory } from '../rl-ranks.types';
import { RlSnapshotDoc } from './rl-link.model';

class RlPodiumEntryDoc {
  @prop({ required: true }) discordId!: string;
  @prop({ required: true }) epicName!: string;
  @prop({ required: true }) value!: number;
  @prop({ type: String, default: null }) detail!: string | null;
  @prop({ default: 0 }) reward!: number;
  @prop({ default: false }) alreadyRewarded!: boolean;
}

class RlPodiumCategoryDoc {
  @prop({ required: true, type: String }) category!: PodiumCategory;
  @prop({ type: () => [RlPodiumEntryDoc], _id: false, default: [] }) entries!: RlPodiumEntryDoc[];
}

class RlAccountSnapshotDoc {
  @prop({ required: true }) accountId!: string;
  @prop({ required: true, type: () => RlSnapshotDoc, _id: false }) snapshot!: RlSnapshotDoc;
}

@index({ week: 1 }, { unique: true })
export class RlPodiumDoc {
  @prop({ required: true }) week!: string;
  @prop({ required: true }) fromS!: number;
  @prop({ required: true }) toS!: number;
  @prop({ default: 0 }) participants!: number;
  @prop({ type: () => [RlPodiumCategoryDoc], _id: false, default: [] }) categories!: RlPodiumCategoryDoc[];
  @prop({ type: () => [RlAccountSnapshotDoc], _id: false, default: [] }) snapshots!: RlAccountSnapshotDoc[];
  @prop({ default: false }) baselinesSaved!: boolean;
  @prop({ default: false }) rewardsPaid!: boolean;
  @prop({ default: 0 }) payAttempts!: number;
  @prop({ type: Date, default: null }) postedAt!: Date | null;
  @prop({ default: 0 }) postAttempts!: number;
}

const RlPodiumModel = getModelForClass(RlPodiumDoc, { schemaOptions: { collection: 'rocket_league_podiums' } });

export type IRlPodium = DocumentType<RlPodiumDoc>;
export default RlPodiumModel;
