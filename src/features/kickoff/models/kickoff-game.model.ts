import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { KickoffGameReplay } from '../kickoff.types';

@index({ editionId: 1, matchId: 1, index: 1 }, { unique: true })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class KickoffGameDoc {
  @prop({ required: true }) editionId!: string;
  @prop({ required: true }) matchId!: string;
  @prop({ required: true }) index!: number;
  @prop({ required: true, type: Object }) replay!: KickoffGameReplay;
}

const KickoffGameModel = getModelForClass(KickoffGameDoc, {
  schemaOptions: { collection: 'kickoff_games', timestamps: true, minimize: false },
});

export type IKickoffGame = DocumentType<KickoffGameDoc>;
export default KickoffGameModel;
