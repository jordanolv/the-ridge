import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { KickoffEntrant, KickoffMatch } from '../bracket/bracket';
import type { KickoffRoundRecord } from '../kickoff.ports';
import type { KickoffBracketSize, KickoffEditionStatus, KickoffFormat, KickoffFormatConfig, KickoffRewards } from '../kickoff.types';

@index({ number: 1 }, { unique: true })
@index({ status: 1 })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class KickoffEditionDoc {
  @prop({ required: true }) number!: number;
  @prop({ required: true, type: String }) status!: KickoffEditionStatus;
  @prop({ required: true }) startsAt!: Date;
  @prop({ type: String }) format?: KickoffFormat;
  @prop({ type: Object }) config?: KickoffFormatConfig;
  @prop() roundHour?: number;
  @prop({ type: Number }) bracketSize?: KickoffBracketSize;
  @prop({ required: true, type: Object }) rewards!: KickoffRewards;
  @prop({ type: [Object], default: [] }) registrations!: KickoffEntrant[];
  @prop({ type: [Object], default: [] }) entrants!: KickoffEntrant[];
  @prop({ type: [Object], default: [] }) matches!: KickoffMatch[];
  @prop({ type: [Object], default: [] }) rounds!: KickoffRoundRecord[];
  @prop({ type: Date, default: null }) awardsAt!: Date | null;
  @prop({ type: Date, default: null }) rewardsPaidAt!: Date | null;
  @prop({ type: Date, default: null }) finishedAt!: Date | null;
  @prop({ required: true }) engineVersion!: number;
  @prop({ default: 0 }) revision!: number;
  createdAt!: Date;
}

const KickoffEditionModel = getModelForClass(KickoffEditionDoc, {
  schemaOptions: { collection: 'kickoff_editions', timestamps: true, minimize: false },
});

export type IKickoffEdition = DocumentType<KickoffEditionDoc>;
export default KickoffEditionModel;
