import type { Client } from 'discord.js';
import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { GameResultRepository } from '../../features/arcade/results/repositories/game-result.repository';
import { ArcadeScheduleService, GAME_HOURS, weekDays } from '../../features/arcade/schedule/services/arcade-schedule.service';
import type { BotClient } from '../../bot/client';
import type { GamesHubSources } from '../../features/games-hub/services/games-hub-buttons.service';
import type { ActiveHubGame, HubQuizState } from '../../features/games-hub/games-hub.types';
import { QUIZ_POST_HOUR, QUIZ_REVEAL_HOUR } from '../../features/quiz/cron/quiz.cron';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import { loadQuizOverrides } from '../../features/quiz/repositories/quiz-reports.repository';
import { withCorrectedAnswer } from '../../features/quiz/services/quiz-question-overrides';
import { parisMidnightUTC, toParisDayYMD } from '../time/day-split';

/** Juste Prix et Avalanche ne gardent pas d'heure de départ : une partie active a démarré aujourd'hui. */
const startOfToday = () => parisMidnightUTC(toParisDayYMD(new Date()));

async function activeGames(): Promise<ActiveHubGame[]> {
  const [bingo, justePrix, avalanche, enigme] = await Promise.all([
    BingoRepository.get(),
    JustePrixRepository.get(),
    AvalancheRepository.get(),
    EnigmeRepository.get(),
  ]);
  const active: ActiveHubGame[] = [];
  if (bingo?.activeThreadId) active.push({ game: 'bingo', startedAt: bingo.activeStartedAt ?? startOfToday() });
  if (justePrix?.activeThreadId) active.push({ game: 'justePrix', startedAt: startOfToday() });
  if (avalanche?.activeThreadId) active.push({ game: 'avalanche', startedAt: startOfToday() });
  if (enigme?.activeThreadId) active.push({ game: 'enigme', startedAt: enigme.startedAt ?? startOfToday() });
  return active;
}

async function quizState(): Promise<HubQuizState> {
  const [config, overrides] = await Promise.all([QuizConfigRepository.get(), loadQuizOverrides()]);
  const revealedAt = config?.lastRevealedAt ? new Date(config.lastRevealedAt) : null;
  return {
    enabled: config?.enabled ?? true,
    running: Boolean(config?.activeMessageId && config.activeQuestions?.length),
    postHour: QUIZ_POST_HOUR,
    revealHour: QUIZ_REVEAL_HOUR,
    lastRevealed: revealedAt
      ? {
          revealedAt,
          questions: (config?.lastRevealedQuestions ?? []).map(question => withCorrectedAnswer(question, overrides)),
          firstCorrect: config?.lastRevealedFirstCorrect ?? {},
          sessionId: config?.lastRevealedSessionId ?? null,
        }
      : null,
  };
}

export function gamesHubSources(client: Client): GamesHubSources {
  return {
    async panelData() {
      const now = new Date();
      const [week, quiz] = await Promise.all([ArcadeScheduleService.getOrCreateWeek(client as BotClient), quizState()]);
      return {
        today: toParisDayYMD(now),
        week: weekDays(now).map(date => ({ date, game: week.days?.[date] ?? null })),
        gameHours: GAME_HOURS,
        quiz: { enabled: quiz.enabled, postHour: quiz.postHour, revealHour: quiz.revealHour },
      };
    },
    async recentResults(limit) {
      const rows = await GameResultRepository.latest(limit);
      return rows.map(row => ({ game: row.game, userId: row.userId, rank: row.rank, at: new Date(row.at) }));
    },
    activeGames,
    quiz: quizState,
  };
}
