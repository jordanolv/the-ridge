import { prop, getModelForClass, index, DocumentType, Severity } from '@typegoose/typegoose';

@index({ guildId: 1 }, { unique: true })
export class RefugeConfigDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: Object, default: {}, allowMixed: Severity.ALLOW }) settings!: Record<string, unknown>;
  @prop({ type: String, default: null }) panelMessageId!: string | null;
  @prop({ type: String, default: null }) panelMessageChannelId!: string | null;
  @prop({ type: String, default: null }) panelSignature!: string | null;
}

const RefugeConfigModel = getModelForClass(RefugeConfigDoc, {
  schemaOptions: { collection: 'refuge_configs', timestamps: true, minimize: false },
});

export type IRefugeConfig = DocumentType<RefugeConfigDoc>;
export default RefugeConfigModel;
