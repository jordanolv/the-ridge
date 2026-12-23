import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1 }, { unique: true })
export class HighlightLeader {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ type: Date, default: null }) announcedAt!: Date | null;
}

const HighlightLeaderModel = getModelForClass(HighlightLeader, {
  schemaOptions: { collection: 'highlight_leaders', timestamps: true },
});

export type IHighlightLeader = DocumentType<HighlightLeader>;
export default HighlightLeaderModel;
