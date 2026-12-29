import QuizConfigModel, { IQuizConfig, IQuizConfigDoc } from '../models/quiz-config.model';
import { QuizQuestion } from '../services/quiz.service';
import { withCorrectedAnswer } from '../services/quiz-question-overrides';

const RECENT_QUESTIONS_KEPT = 1000;

export class QuizConfigRepository {
  static async get(): Promise<IQuizConfig | null> {
    return QuizConfigModel.findOne().lean<IQuizConfig>();
  }

  static async getOrCreate(): Promise<IQuizConfigDoc> {
    const existing = await QuizConfigModel.findOne();
    if (existing) return existing;
    return QuizConfigModel.create({ activeAnswers: {} });
  }

  static async setActiveQuestions(messageId: string, questions: QuizQuestion[], activeUntil: Date, sessionId: string): Promise<void> {
    const doc = await this.getOrCreate();
    doc.activeMessageId = messageId;
    doc.activeSessionId = sessionId;
    doc.activeQuestions = questions;
    doc.activeUntil = activeUntil;
    doc.activeThemeChoices = {};
    doc.activeAnswers = {};
    doc.activeAnswerCorrect = {};
    doc.firstCorrectByQuestion = {};
    const prev = doc.recentQuestionTexts ?? [];
    doc.recentQuestionTexts = [...prev, ...questions.map((q) => q.id)].slice(-RECENT_QUESTIONS_KEPT);
    doc.markModified('activeQuestions');
    doc.markModified('activeThemeChoices');
    doc.markModified('activeAnswers');
    doc.markModified('activeAnswerCorrect');
    doc.markModified('firstCorrectByQuestion');
    doc.markModified('recentQuestionTexts');
    await doc.save();
  }

  static async setAnnounceMessage(messageId: string | null): Promise<void> {
    await QuizConfigModel.updateOne(
      {},
      messageId ? { $set: { announceMessageId: messageId } } : { $unset: { announceMessageId: '' } },
    );
  }

  static async saveThemeChoice(userId: string, questionId: string): Promise<void> {
    await QuizConfigModel.updateOne({}, { $set: { [`activeThemeChoices.${userId}`]: questionId } });
  }

  /** Une seule réponse par joueur, même sur deux clics simultanés : seul celui qui écrit la réponse est payé. */
  static async claimAnswer(
    userId: string,
    choiceIndex: number,
    questionId: string,
    isCorrect: boolean,
    sessionId: string | undefined,
  ): Promise<{ claimed: boolean; isFirst: boolean }> {
    const sameSession = sessionId ? { activeSessionId: sessionId } : {};
    const answer = await QuizConfigModel.updateOne(
      { ...sameSession, [`activeAnswers.${userId}`]: { $exists: false }, [`activeThemeChoices.${userId}`]: questionId },
      { $set: { [`activeAnswers.${userId}`]: choiceIndex, [`activeAnswerCorrect.${userId}`]: isCorrect } },
    );
    if (answer.modifiedCount !== 1) return { claimed: false, isFirst: false };
    if (!isCorrect) return { claimed: true, isFirst: false };
    const first = await QuizConfigModel.updateOne(
      { ...sameSession, [`firstCorrectByQuestion.${questionId}`]: { $exists: false } },
      { $set: { [`firstCorrectByQuestion.${questionId}`]: userId } },
    );
    return { claimed: true, isFirst: first.modifiedCount === 1 };
  }

  static async archiveReveal(
    questions: QuizQuestion[],
    firstCorrect: Record<string, string>,
    sessionId: string | undefined,
    revealedAt = new Date(),
  ): Promise<void> {
    const archived = { lastRevealedAt: revealedAt, lastRevealedQuestions: questions, lastRevealedFirstCorrect: firstCorrect };
    await QuizConfigModel.updateOne(
      {},
      sessionId
        ? { $set: { ...archived, lastRevealedSessionId: sessionId } }
        : { $set: archived, $unset: { lastRevealedSessionId: '' } },
      { upsert: true },
    );
  }

  static async weeklyResetAt(): Promise<Date | null> {
    const config = await QuizConfigModel.findOne().select('weeklyResetAt').lean();
    return config?.weeklyResetAt ? new Date(config.weeklyResetAt) : null;
  }

  static async markWeeklyReset(at = new Date()): Promise<Date> {
    await QuizConfigModel.updateOne({}, { $set: { weeklyResetAt: at } }, { upsert: true });
    return at;
  }

  static async applyCorrection(questionId: string, choiceText: string): Promise<void> {
    const doc = await QuizConfigModel.findOne();
    if (!doc) return;
    const overrides = new Map([[questionId, { questionId, correctChoiceText: choiceText, disabled: false }]]);
    doc.activeQuestions = (doc.activeQuestions ?? []).map((q) => withCorrectedAnswer(q, overrides));
    doc.lastRevealedQuestions = (doc.lastRevealedQuestions ?? []).map((q) => withCorrectedAnswer(q, overrides));
    doc.markModified('activeQuestions');
    doc.markModified('lastRevealedQuestions');
    await doc.save();
  }

  static async clearActiveQuestion(): Promise<void> {
    const doc = await this.getOrCreate();
    doc.activeMessageId = undefined;
    doc.activeChannelId = undefined;
    doc.activeSessionId = undefined;
    doc.activeSessionBackfillPending = undefined;
    doc.activeQuestions = [];
    doc.activeUntil = undefined;
    doc.activeThemeChoices = {};
    doc.activeAnswers = {};
    doc.activeAnswerCorrect = {};
    doc.firstCorrectByQuestion = {};
    doc.markModified('activeQuestions');
    doc.markModified('activeThemeChoices');
    doc.markModified('activeAnswers');
    doc.markModified('activeAnswerCorrect');
    doc.markModified('firstCorrectByQuestion');
    await doc.save();
  }
}
