import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { ArenaGame } from '../arena.types';

@index({ editionId: 1, matchId: 1, index: 1 }, { unique: true })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class ArenaGameDoc {
  @prop({ required: true }) editionId!: string;
  @prop({ required: true }) matchId!: string;
  @prop({ required: true }) index!: number;
  @prop({ required: true, type: Object }) replay!: ArenaGame;
}

const ArenaGameModel = getModelForClass(ArenaGameDoc, {
  schemaOptions: { collection: 'kickoff_games', timestamps: true, minimize: false },
});

export type IKickoffGame = DocumentType<ArenaGameDoc>;
export default ArenaGameModel;
