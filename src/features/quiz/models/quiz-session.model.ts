import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import type { QuizQuestion } from '../services/quiz.service';

@index({ sessionId: 1 }, { unique: true })
@index({ postedAt: -1 })
export class QuizSession {
  @prop({ required: true })
  sessionId!: string;

  /** Jour du quiz à Paris (`yyyy-MM-dd`). */
  @prop({ required: true })
  dateKey!: string;

  @prop({ type: () => [Object], default: [] })
  questions!: QuizQuestion[];

  @prop({ required: true })
  postedAt!: Date;
}

const QuizSessionModel = getModelForClass(QuizSession, { schemaOptions: { collection: 'quiz_sessions' } });

export type IQuizSessionDoc = DocumentType<QuizSession>;
export default QuizSessionModel;
