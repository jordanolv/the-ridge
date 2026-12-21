import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import type { QuizReportStatus } from '../quiz-reports.types';

class QuizReportSnapshot {
  @prop({ required: true })
  question!: string;

  @prop({ type: () => [String], default: [] })
  choices!: string[];

  @prop({ required: true })
  answer!: number;

  @prop({ type: () => String, default: null })
  theme!: string | null;

  @prop({ type: () => String, default: null })
  subtheme!: string | null;
}

@index({ guildId: 1, sessionId: 1, questionId: 1, reporterId: 1 }, { unique: true })
@index({ guildId: 1, status: 1, questionId: 1 })
export class QuizQuestionReport {
  @prop({ required: true })
  guildId!: string;

  @prop({ required: true })
  sessionId!: string;

  @prop({ required: true })
  dateKey!: string;

  @prop({ required: true })
  questionId!: string;

  @prop({ type: () => QuizReportSnapshot, _id: false, required: true })
  snapshot!: QuizReportSnapshot;

  @prop({ required: true })
  reporterId!: string;

  @prop({ type: () => String, default: null })
  reason!: string | null;

  @prop({ type: () => String, default: 'open' })
  status!: QuizReportStatus;

  @prop({ required: true })
  createdAt!: Date;

  @prop({ type: () => Date, default: null })
  resolvedAt!: Date | null;

  @prop({ type: () => String, default: null })
  resolvedBy!: string | null;
}

const QuizQuestionReportModel = getModelForClass(QuizQuestionReport, {
  schemaOptions: { collection: 'quiz_question_reports' },
});

export type IQuizQuestionReportDoc = DocumentType<QuizQuestionReport>;
export default QuizQuestionReportModel;
