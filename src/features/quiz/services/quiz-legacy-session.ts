import { toParisDayYMD } from '../../../shared/time/day-split';
import QuizConfigModel from '../models/quiz-config.model';
import { QuizHistoryRepository } from '../repositories/quiz-history.repository';
import { quizParticipationStore } from '../repositories/quiz-reports.repository';
import { QuizSessionRepository } from '../repositories/quiz-session.repository';
import { consecutiveDaysBefore, shiftDateKey } from './quiz-streak-restore';

const HISTORY_DAYS = 120;

/**
 * Série d'un joueur juste avant `dateKey`, pour une réponse donnée avant que la participation la garde.
 * Bonne réponse : la série en base la compte déjà. Mauvaise : elle a été remise à zéro, on la recompte
 * d'après les gains journalisés, à condition que la dernière bonne réponse date de la veille.
 */
export async function recoverPreviousStreak(userId: string, dateKey: string, isCorrect: boolean): Promise<number | null> {
  const stats = await QuizHistoryRepository.stats(userId);
  if (!stats) return null;
  const lastCorrectDay = stats.lastCorrectAt ? toParisDayYMD(stats.lastCorrectAt) : null;
  if (isCorrect) return lastCorrectDay === dateKey ? Math.max(0, stats.streak - 1) : null;
  if (lastCorrectDay !== shiftDateKey(dateKey, -1)) return 0;
  const since = new Date(Date.parse(`${shiftDateKey(dateKey, -HISTORY_DAYS)}T00:00:00Z`));
  return Math.max(1, consecutiveDaysBefore(await QuizHistoryRepository.winDays(userId, since), dateKey));
}

async function backfillParticipations(sessionId: string, dateKey: string, answeredAt: Date): Promise<void> {
  const config = await QuizConfigModel.findOne().lean();
  const questions = config?.activeQuestions ?? [];
  for (const [userId, choiceIndex] of Object.entries(config?.activeAnswers ?? {})) {
    const question = questions.find(q => q.id === config?.activeThemeChoices?.[userId]);
    if (!question) continue;
    const isCorrect = choiceIndex === question.answer;
    await quizParticipationStore.record({
      sessionId,
      dateKey,
      userId,
      questionId: question.id,
      choiceIndex,
      choiceText: question.choices[choiceIndex] ?? '',
      isCorrect,
      isFirst: config?.firstCorrectByQuestion?.[question.id] === userId,
      previousStreak: await recoverPreviousStreak(userId, dateKey, isCorrect),
      answeredAt,
    });
  }
}

/** Donne une session aux quiz publiés avant l'archivage des réponses, pour pouvoir les signaler et les rattraper. */
export async function adoptLegacyQuizSessions(now = new Date()): Promise<void> {
  const config = await QuizConfigModel.findOne().lean();
  if (!config) return;

  if (config.activeQuestions?.length && config.activeMessageId && !config.activeSessionId) {
    const activeUntil = config.activeUntil ? new Date(config.activeUntil) : now;
    const dateKey = toParisDayYMD(activeUntil);
    const sessionId = await QuizSessionRepository.create(dateKey, config.activeQuestions, now);
    const claimed = await QuizConfigModel.updateOne(
      { _id: config._id, activeMessageId: config.activeMessageId, activeSessionId: { $exists: false } },
      { $set: { activeSessionId: sessionId } },
    );
    if (claimed.modifiedCount === 1) {
      await backfillParticipations(sessionId, dateKey, new Date(Math.min(now.getTime(), activeUntil.getTime())));
    }
  }

  if (config.lastRevealedQuestions?.length && config.lastRevealedAt && !config.lastRevealedSessionId) {
    const sessionId = await QuizSessionRepository.create(toParisDayYMD(new Date(config.lastRevealedAt)), config.lastRevealedQuestions, now);
    await QuizConfigModel.updateOne({ _id: config._id, lastRevealedSessionId: { $exists: false } }, { $set: { lastRevealedSessionId: sessionId } });
  }
}
