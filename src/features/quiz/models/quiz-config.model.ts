import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';
import { QuizQuestion } from '../services/quiz.service';

export class QuizConfig {
  @prop({ default: true })
  enabled!: boolean;

  @prop()
  activeMessageId?: string;

  /** Salon où le quiz actif a été publié : sa révélation y reste même si le routage change entre-temps */
  @prop()
  activeChannelId?: string;

  /** Une question par thème proposé aujourd'hui */
  @prop({ type: () => [Object], default: [] })
  activeQuestions!: QuizQuestion[];

  @prop()
  activeUntil?: Date;

  /** Session `quiz_sessions` du quiz actif : relie réponses, signalements et rattrapages. */
  @prop()
  activeSessionId?: string;

  /** Réponses d'un quiz adopté encore à archiver : l'archivage reprend tant qu'il n'est pas terminé. */
  @prop()
  activeSessionBackfillPending?: boolean;

  /** Message d'annonce dans le channel général, supprimé au récap */
  @prop()
  announceMessageId?: string;

  /** userId -> questionId du thème choisi (verrouillé au premier clic) */
  @prop({ type: Object, default: {} })
  activeThemeChoices!: Record<string, string>;

  /** userId -> choiceIndex (stocké comme objet JSON) */
  @prop({ type: Object, default: {} })
  activeAnswers!: Record<string, number>;

  /** userId -> réponse jugée bonne au moment de la réponse, avant toute correction */
  @prop({ type: Object, default: {} })
  activeAnswerCorrect!: Record<string, boolean>;

  /** questionId -> userId du premier à avoir bien répondu */
  @prop({ type: Object, default: {} })
  firstCorrectByQuestion!: Record<string, string>;

  /** Dernier quiz révélé, relu par le bouton « Réponses du quiz » une fois la révélation passée */
  @prop()
  lastRevealedAt?: Date;

  @prop({ type: () => [Object], default: [] })
  lastRevealedQuestions!: QuizQuestion[];

  @prop({ type: Object, default: {} })
  lastRevealedFirstCorrect!: Record<string, string>;

  @prop()
  lastRevealedSessionId?: string;

  /** Dernière remise à zéro de `stats.quiz.weeklyCorrect` (récap du dimanche) */
  @prop()
  weeklyResetAt?: Date;

  /** Ids des dernières questions posées (anti-répétition) */
  @prop({ type: () => [String], default: [] })
  recentQuestionTexts!: string[];
}

const QuizConfigModel = getModelForClass(QuizConfig, {
  schemaOptions: { collection: 'quiz_config', timestamps: true },
});

export type IQuizConfig = QuizConfig;
export type IQuizConfigDoc = DocumentType<QuizConfig>;
export default QuizConfigModel;
