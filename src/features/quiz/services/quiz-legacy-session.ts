import { toParisDayYMD } from '../../../shared/time/day-split';
import QuizConfigModel from '../models/quiz-config.model';
import { readQuizStreak } from '../../../shared/games/quiz-player-stats';
import { QuizHistoryRepository } from '../repositories/quiz-history.repository';
import { quizParticipationStore } from '../repositories/quiz-reports.repository';
import { QuizSessionRepository } from '../repositories/quiz-session.repository';
import { consecutiveDaysBefore, shiftDateKey } from './quiz-streak-restore';

const HISTORY_DAYS = 120;

const dateKeyOf = (activeUntil: Date | undefined, now: Date) => toParisDayYMD(activeUntil ? new Date(activeUntil) : now);

/**
 * Série d'un joueur juste avant `dateKey`, pour une réponse donnée avant que la participation la garde.
 * Bonne réponse : la série en base la compte déjà. Mauvaise : elle a été remise à zéro, on la recompte
 * d'après les gains journalisés, à condition que la dernière bonne réponse date de la veille.
 */
export async function recoverPreviousStreak(userId: string, dateKey: string, isCorrect: boolean): Promise<number | null> {
  const stats = await readQuizStreak(userId);
  if (!stats) return null;
  const lastCorrectDay = stats.lastCorrectAt ? toParisDayYMD(stats.lastCorrectAt) : null;
  if (isCorrect) return lastCorrectDay === dateKey ? Math.max(0, (stats.streak ?? 1) - 1) : null;
  if (lastCorrectDay !== shiftDateKey(dateKey, -1)) return 0;
  const since = new Date(Date.parse(`${shiftDateKey(dateKey, -HISTORY_DAYS)}T00:00:00Z`));
  return Math.max(1, consecutiveDaysBefore(await QuizHistoryRepository.winDays(userId, since), dateKey));
}

/**
 * Archive en participation chaque réponse du quiz actif qui n'en a pas encore ; rejouable sans doublon.
 * Le verdict est celui rendu au joueur (`activeAnswerCorrect`), sinon celui des questions tirées : jamais
 * la copie active, qu'une correction a pu modifier depuis.
 */
export async function reconcileActiveParticipations(sessionId: string, dateKey: string, answeredAt: Date): Promise<void> {
  const [config, recorded, session] = await Promise.all([
    QuizConfigModel.findOne().lean(),
    quizParticipationStore.userIds(sessionId),
    QuizSessionRepository.find(sessionId),
  ]);
  if (config?.activeSessionId !== sessionId || !session) return;
  for (const [userId, choiceIndex] of Object.entries(config.activeAnswers ?? {})) {
    if (recorded.has(userId)) continue;
    const question = session.questions.find(q => q.id === config.activeThemeChoices?.[userId]);
    if (!question) continue;
    const isCorrect = config.activeAnswerCorrect?.[userId] ?? choiceIndex === question.answer;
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

/**
 * Donne une session aux quiz publiés avant l'archivage des réponses, pour pouvoir les signaler et les rattraper.
 * L'archivage des réponses déjà données est idempotent et repris (démarrage, révélation) tant qu'il reste marqué en cours.
 */
export async function adoptLegacyQuizSessions(now = new Date()): Promise<void> {
  const config = await QuizConfigModel.findOne().lean();
  if (!config) return;

  if (config.activeQuestions?.length && config.activeMessageId && !config.activeSessionId) {
    const sessionId = await QuizSessionRepository.create(dateKeyOf(config.activeUntil, now), config.activeQuestions, now);
    await QuizConfigModel.updateOne(
      { _id: config._id, activeMessageId: config.activeMessageId, activeSessionId: { $exists: false } },
      { $set: { activeSessionId: sessionId, activeSessionBackfillPending: true } },
    );
  }

  const pending = await QuizConfigModel.findOne({ activeSessionBackfillPending: true }).lean();
  if (pending?.activeSessionId) {
    const activeUntil = pending.activeUntil ? new Date(pending.activeUntil) : now;
    await reconcileActiveParticipations(pending.activeSessionId, dateKeyOf(pending.activeUntil, now), new Date(Math.min(now.getTime(), activeUntil.getTime())));
    await QuizConfigModel.updateOne(
      { _id: pending._id, activeSessionId: pending.activeSessionId },
      { $unset: { activeSessionBackfillPending: '' } },
    );
  }

  if (config.lastRevealedQuestions?.length && config.lastRevealedAt && !config.lastRevealedSessionId) {
    const sessionId = await QuizSessionRepository.create(toParisDayYMD(new Date(config.lastRevealedAt)), config.lastRevealedQuestions, now);
    await QuizConfigModel.updateOne({ _id: config._id, lastRevealedSessionId: { $exists: false } }, { $set: { lastRevealedSessionId: sessionId } });
  }
}
