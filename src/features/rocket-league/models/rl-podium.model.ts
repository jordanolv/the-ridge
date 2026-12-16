import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import type { PodiumCategory } from '../rl-ranks.types';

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

@index({ week: 1 }, { unique: true })
export class RlPodiumDoc {
  @prop({ required: true }) week!: string;
  @prop({ required: true }) fromS!: number;
  @prop({ required: true }) toS!: number;
  @prop({ default: 0 }) participants!: number;
  @prop({ type: () => [RlPodiumCategoryDoc], _id: false, default: [] }) categories!: RlPodiumCategoryDoc[];
  @prop({ type: Date, default: null }) postedAt!: Date | null;
  @prop({ default: 0 }) postAttempts!: number;
}

const RlPodiumModel = getModelForClass(RlPodiumDoc, { schemaOptions: { collection: 'rocket_league_podiums' } });

export type IRlPodium = DocumentType<RlPodiumDoc>;
export default RlPodiumModel;
