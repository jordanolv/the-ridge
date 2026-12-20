import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1, userId: 1, milestone: 1, seriesStartDay: 1 }, { unique: true })
export class HighlightDailyStreak {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) milestone!: number;
  @prop({ required: true }) seriesStartDay!: string;
  @prop({ required: true }) announcedAt!: Date;
}

const HighlightDailyStreakModel = getModelForClass(HighlightDailyStreak, {
  schemaOptions: { collection: 'highlight_daily_streaks' },
});

export type IHighlightDailyStreak = DocumentType<HighlightDailyStreak>;
export default HighlightDailyStreakModel;
