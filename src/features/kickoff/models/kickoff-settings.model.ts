import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { KickoffChannelSettings, KickoffLaunchInput, KickoffRecurrence } from '../kickoff.types';

@index({ key: 1 }, { unique: true })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class KickoffSettingsDoc {
  @prop({ required: true }) key!: string;
  @prop({ type: String, default: null }) announceChannelId!: string | null;
  @prop({ type: Object, default: null }) channel!: KickoffChannelSettings | null;
  @prop({ type: Object, default: null }) recurrence!: KickoffRecurrence | null;
  @prop({ type: Object, default: null }) defaults!: KickoffLaunchInput | null;
}

const KickoffSettingsModel = getModelForClass(KickoffSettingsDoc, {
  schemaOptions: { collection: 'kickoff_settings', timestamps: true, minimize: false },
});

export type IKickoffSettings = DocumentType<KickoffSettingsDoc>;
export default KickoffSettingsModel;
