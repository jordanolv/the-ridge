import { getModelForClass, index, prop } from '@typegoose/typegoose';

@index({ questionId: 1 }, { unique: true })
export class QuizQuestionOverride {
  @prop({ required: true })
  questionId!: string;

  @prop({ type: () => String, default: null })
  correctChoiceText!: string | null;

  @prop({ default: false })
  disabled!: boolean;

  @prop({ type: () => String, default: null })
  updatedBy!: string | null;
}

const QuizQuestionOverrideModel = getModelForClass(QuizQuestionOverride, {
  schemaOptions: { collection: 'quiz_question_overrides', timestamps: true },
});

export default QuizQuestionOverrideModel;
