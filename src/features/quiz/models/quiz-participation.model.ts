import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

class QuizCatchUp {
  @prop({ required: true })
  choiceText!: string;

  @prop({ default: false })
  first!: boolean;

  @prop({ type: () => [String], default: [] })
  tiers!: string[];

  @prop({ required: true })
  plannedAt!: Date;

  @prop({ type: () => Date, default: null })
  completedAt!: Date | null;

  @prop({ default: false })
  streakRestored!: boolean;

  @prop({ default: false })
  streakBonus!: boolean;
}

@index({ sessionId: 1, userId: 1 }, { unique: true })
@index({ sessionId: 1, questionId: 1 })
@index({ userId: 1, dateKey: 1 })
export class QuizParticipation {
  @prop({ required: true })
  sessionId!: string;

  @prop({ required: true })
  dateKey!: string;

  @prop({ required: true })
  userId!: string;

  @prop({ required: true })
  questionId!: string;

  @prop({ required: true })
  choiceIndex!: number;

  @prop({ required: true })
  choiceText!: string;

  @prop({ required: true })
  isCorrect!: boolean;

  @prop({ default: false })
  isFirst!: boolean;

  @prop({ type: () => Number, default: null })
  previousStreak!: number | null;

  @prop({ required: true })
  answeredAt!: Date;

  @prop({ type: () => QuizCatchUp, _id: false, default: null })
  catchUp!: QuizCatchUp | null;

  @prop({ type: () => [String], default: null })
  milestoneTiers!: string[] | null;

  @prop({ type: () => Date, default: null })
  milestoneCompletedAt!: Date | null;
}

const QuizParticipationModel = getModelForClass(QuizParticipation, {
  schemaOptions: { collection: 'quiz_participations', timestamps: true },
});

export type IQuizParticipationDoc = DocumentType<QuizParticipation>;
export default QuizParticipationModel;
