import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1 }, { unique: true })
export class GamesHubConfigDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: Boolean, default: true }) midnightCleanupEnabled!: boolean;
  @prop({ type: Boolean, default: true }) dynamicNameEnabled!: boolean;
  @prop({ type: String }) idleName?: string;
  @prop({ type: String }) nameTemplate?: string;
  @prop({ type: String, default: null }) panelMessageId!: string | null;
  @prop({ type: String, default: null }) panelMessageChannelId!: string | null;
  @prop({ type: String, default: null }) panelSignature!: string | null;
  @prop({ type: String, default: null }) originalNameChannelId!: string | null;
  @prop({ type: String, default: null }) originalChannelName!: string | null;
}

const GamesHubConfigModel = getModelForClass(GamesHubConfigDoc, {
  schemaOptions: { collection: 'games_hub_configs', timestamps: true, minimize: false },
});

export type IGamesHubConfig = DocumentType<GamesHubConfigDoc>;
export default GamesHubConfigModel;
