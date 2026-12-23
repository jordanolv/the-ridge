import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1, userId: 1, playlist: 1 }, { unique: true })
export class HighlightRlRank {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) playlist!: string;
  @prop({ required: true }) bestTier!: number;
  @prop({ type: Date, default: null }) announcedAt!: Date | null;
}

const HighlightRlRankModel = getModelForClass(HighlightRlRank, {
  schemaOptions: { collection: 'highlight_rl_ranks', timestamps: true },
});

export type IHighlightRlRank = DocumentType<HighlightRlRank>;
export default HighlightRlRankModel;
