import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { KickoffCar, KickoffStats } from '../rocket-league.types';

@index({ userId: 1 }, { unique: true })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class KickoffPlayerDoc {
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) name!: string;
  @prop({ required: true, type: Object }) stats!: KickoffStats;
  @prop({ required: true, type: Object }) car!: KickoffCar;
  updatedAt!: Date;
}

const KickoffPlayerModel = getModelForClass(KickoffPlayerDoc, {
  schemaOptions: { collection: 'kickoff_players', timestamps: true, minimize: false },
});

export type IKickoffPlayer = DocumentType<KickoffPlayerDoc>;
export default KickoffPlayerModel;
