import { fromZonedTime } from 'date-fns-tz';
import { toParisDayYMD } from '../../../shared/time/day-split';
import type { QuizPlayerStreak, QuizStreakUpdate } from './quiz-reports.ports';

const DAY_MS = 24 * 3600 * 1000;

const dayNumber = (dateKey: string) => Math.round(Date.parse(`${dateKey}T00:00:00Z`) / DAY_MS);

export const shiftDateKey = (dateKey: string, days: number) =>
  new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Nombre de jours gagnés d'affilée qui précèdent immédiatement `dateKey`. */
export function consecutiveDaysBefore(days: ReadonlySet<string>, dateKey: string): number {
  let count = 0;
  while (days.has(shiftDateKey(dateKey, -(count + 1)))) count++;
  return count;
}

export interface StreakRestoreInput {
  dateKey: string;
  answeredAt: Date;
  previousStreak: number | null;
  current: QuizPlayerStreak;
  /** Le joueur a répondu à un quiz plus récent que la session rattrapée. */
  answeredLater: boolean;
  now: Date;
  revealHour: number;
  /** Dernière remise à zéro réellement faite du compteur hebdo ; sans elle, l'heure prévue du récap du dimanche. */
  weeklyResetAt: Date | null;
}

export interface StreakRestoreResult {
  update: QuizStreakUpdate;
  restored: boolean;
}

/** Le compteur hebdo est remis à zéro à la révélation du dimanche : on ne crédite que la semaine en cours. */
export function sameQuizWeek(dateKey: string, now: Date, revealHour: number): boolean {
  const day = new Date(`${dateKey}T00:00:00Z`);
  const sunday = new Date(day.getTime() + ((7 - day.getUTCDay()) % 7) * DAY_MS).toISOString().slice(0, 10);
  const weeklyReset = fromZonedTime(`${sunday}T${String(revealHour).padStart(2, '0')}:00:00`, 'Europe/Paris');
  return now.getTime() < weeklyReset.getTime();
}

/**
 * Série 🔥 d'un joueur dont la réponse du jour `dateKey` devient bonne après coup.
 * La série d'avant (`previousStreak`) gagne un jour ; si le joueur a déjà enchaîné dès le lendemain,
 * les deux morceaux sont recollés. Une série déjà plus haute n'est jamais écrasée, une série
 * cassée depuis n'est pas ressuscitée, et sans `previousStreak` la série reste telle quelle.
 */
export function restoreQuizStreak(input: StreakRestoreInput): StreakRestoreResult {
  const streak = input.current.streak ?? 0;
  const bestStreak = input.current.bestStreak ?? 0;
  const counted = input.weeklyResetAt
    ? input.answeredAt.getTime() > input.weeklyResetAt.getTime()
    : sameQuizWeek(input.dateKey, input.now, input.revealHour);
  const weeklyCorrect: 0 | 1 = counted ? 1 : 0;
  const unchanged = (best = bestStreak): StreakRestoreResult => ({
    update: { streak, bestStreak: Math.max(best, streak), lastCorrectAt: input.current.lastCorrectAt, weeklyCorrect },
    restored: false,
  });

  if (input.previousStreak === null) return unchanged();
  const chain = input.previousStreak + 1;
  const sessionDay = dayNumber(input.dateKey);
  const lastCorrectDay = input.current.lastCorrectAt ? dayNumber(toParisDayYMD(input.current.lastCorrectAt)) : null;

  if (lastCorrectDay !== null && lastCorrectDay > sessionDay) {
    const chainStart = lastCorrectDay - streak + 1;
    if (streak > 0 && chainStart === sessionDay + 1) {
      const merged = streak + chain;
      return {
        update: { streak: merged, bestStreak: Math.max(bestStreak, merged), lastCorrectAt: input.current.lastCorrectAt, weeklyCorrect },
        restored: true,
      };
    }
    return unchanged(Math.max(bestStreak, chain));
  }

  if (lastCorrectDay === sessionDay || input.answeredLater) return unchanged(Math.max(bestStreak, chain));

  if (streak >= chain) return unchanged(Math.max(bestStreak, chain));
  return {
    update: { streak: chain, bestStreak: Math.max(bestStreak, chain), lastCorrectAt: input.answeredAt, weeklyCorrect },
    restored: true,
  };
}
