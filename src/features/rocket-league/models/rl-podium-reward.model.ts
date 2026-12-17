import { prop, getModelForClass, index } from '@typegoose/typegoose';
import type { PodiumCategory } from '../rl-ranks.types';

@index({ week: 1, discordId: 1 }, { unique: true })
export class RlPodiumRewardDoc {
  @prop({ required: true }) week!: string;
  @prop({ required: true }) discordId!: string;
  @prop({ required: true, type: String }) category!: PodiumCategory;
  @prop({ required: true }) amount!: number;
  @prop({ required: true, type: Date }) at!: Date;
  @prop({ default: false }) paid!: boolean;
}

const RlPodiumRewardModel = getModelForClass(RlPodiumRewardDoc, { schemaOptions: { collection: 'rocket_league_podium_rewards' } });

export default RlPodiumRewardModel;
