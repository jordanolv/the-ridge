import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { ArenaChannelSettings, ArenaRecurrence } from '../arena.types';

@index({ key: 1 }, { unique: true })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class ArenaSettingsDoc {
  @prop({ required: true }) key!: string;
  @prop({ type: String, default: null }) announceChannelId!: string | null;
  @prop({ type: Object, default: null }) channel!: ArenaChannelSettings | null;
  @prop({ type: Object, default: null }) recurrence!: ArenaRecurrence | null;
  @prop({ type: Object, default: null }) defaults!: Record<string, unknown> | null;
}

const ArenaSettingsModel = getModelForClass(ArenaSettingsDoc, {
  schemaOptions: { collection: 'kickoff_settings', timestamps: true, minimize: false },
});

export type IKickoffSettings = DocumentType<ArenaSettingsDoc>;
export default ArenaSettingsModel;
