import { toZonedTime } from 'date-fns-tz';
import UserModel from '../../features/user/models/user.model';

const TZ = 'Europe/Paris';
const WRITE_ATTEMPTS = 5;

export interface QuizStreakState {
  /** Valeurs brutes lues en base, renvoyées telles quelles comme garde de l'écriture. */
  streak: number | null;
  bestStreak: number | null;
  lastCorrectAt: Date | null;
  lastAnsweredAt: Date | null;
  weeklyResetAt: Date | null;
}

export interface QuizStreakChange {
  streak: number;
  bestStreak: number;
  lastCorrectAt: Date | null;
  weeklyCorrect: 0 | 1;
}

export type QuizCatchUpWrite = 'applied' | 'already' | 'conflict' | 'missing';

export interface QuizAnswerStats {
  /** Série en cours (bonne réponse) ou série qui vient d'être perdue (mauvaise). */
  streak: number;
  /** Série encore valable avant la réponse ; `null` sans compte joueur. */
  previousStreak: number | null;
}

/**
 * La série, `lastCorrectAt`, `lastAnsweredAt` et la remise à zéro hebdo ne s'écrivent que si leur valeur lue n'a pas bougé : une réponse au quiz
 * et un rattrapage d'une ancienne réponse ne peuvent pas écraser l'écriture de l'autre.
 */
const unchangedStreak = (discordId: string, expected: QuizStreakState) => ({
  discordId,
  'stats.quiz.streak': expected.streak,
  'stats.quiz.lastCorrectAt': expected.lastCorrectAt,
  'stats.quiz.lastAnsweredAt': expected.lastAnsweredAt,
  'stats.quiz.weeklyResetAt': expected.weeklyResetAt,
});

export async function readQuizStreak(discordId: string): Promise<QuizStreakState | null> {
  const user = await UserModel.findOne({ discordId }).select('stats.quiz').lean<any>();
  if (!user) return null;
  const quiz = user.stats?.quiz ?? {};
  return {
    streak: typeof quiz.streak === 'number' ? quiz.streak : null,
    bestStreak: typeof quiz.bestStreak === 'number' ? quiz.bestStreak : null,
    lastCorrectAt: quiz.lastCorrectAt ? new Date(quiz.lastCorrectAt) : null,
    lastAnsweredAt: quiz.lastAnsweredAt ? new Date(quiz.lastAnsweredAt) : null,
    weeklyResetAt: quiz.weeklyResetAt ? new Date(quiz.weeklyResetAt) : null,
  };
}

export async function recordQuizAnswer(discordId: string, isCorrect: boolean, now = new Date()): Promise<QuizAnswerStats> {
  const dayKey = (d: Date) => toZonedTime(d, TZ).toDateString();
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await readQuizStreak(discordId);
    if (!current) return { streak: 0, previousStreak: null };
    const continues = Boolean(current.lastCorrectAt && dayKey(current.lastCorrectAt) === dayKey(yesterday));
    const previousStreak = continues ? current.streak ?? 0 : 0;
    const streak = isCorrect ? previousStreak + 1 : 0;
    const update = isCorrect
      ? {
          $set: { 'stats.quiz.streak': streak, 'stats.quiz.lastCorrectAt': now, 'stats.quiz.lastAnsweredAt': now },
          $max: { 'stats.quiz.bestStreak': streak },
          $inc: { 'stats.quiz.totalAnswered': 1, 'stats.quiz.totalCorrect': 1, 'stats.quiz.weeklyCorrect': 1 },
        }
      : { $set: { 'stats.quiz.streak': 0, 'stats.quiz.lastAnsweredAt': now }, $inc: { 'stats.quiz.totalAnswered': 1 } };
    const result = await UserModel.updateOne(unchangedStreak(discordId, current), update);
    if (result.modifiedCount === 1) return { streak: isCorrect ? streak : current.streak ?? 0, previousStreak };
  }
  throw new Error('série du quiz modifiée pendant la réponse');
}

/** Écrit la série rattrapée et son reçu ensemble, une seule fois par reçu. */
export async function applyQuizCatchUp(
  discordId: string,
  receipt: string,
  expected: QuizStreakState,
  change: QuizStreakChange,
): Promise<QuizCatchUpWrite> {
  const result = await UserModel.updateOne(
    { ...unchangedStreak(discordId, expected), quizCatchUpReceipts: { $ne: receipt } },
    {
      $set: {
        'stats.quiz.streak': change.streak,
        ...(change.lastCorrectAt ? { 'stats.quiz.lastCorrectAt': change.lastCorrectAt } : {}),
      },
      $max: { 'stats.quiz.bestStreak': change.bestStreak },
      $inc: { 'stats.quiz.totalCorrect': 1, 'stats.quiz.weeklyCorrect': change.weeklyCorrect },
      $push: { quizCatchUpReceipts: receipt },
    },
  );
  if (result.modifiedCount === 1) return 'applied';
  const user = await UserModel.findOne({ discordId }).select('quizCatchUpReceipts').lean<any>();
  if (!user) return 'missing';
  return (user.quizCatchUpReceipts ?? []).includes(receipt) ? 'already' : 'conflict';
}

/** Le reset change `weeklyResetAt` de chaque joueur : un rattrapage calculé avant lui échoue sa garde et recompte. */
export async function resetWeeklyQuizCounters(resetAt: Date): Promise<void> {
  await UserModel.updateMany({}, { $set: { 'stats.quiz.weeklyCorrect': 0, 'stats.quiz.weeklyResetAt': resetAt } });
}
