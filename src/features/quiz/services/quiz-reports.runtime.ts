import type { Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { EXPEDITION_TIER_CHANCES, rollExpeditionTier } from '../../peak-hunters/constants/peak-hunters.constants';
import type { ExpeditionTier } from '../../peak-hunters/types/peak-hunters.types';
import { QUIZ_REVEAL_HOUR } from '../cron/quiz.cron';
import { QuizConfigRepository } from '../repositories/quiz-config.repository';
import {
  quizOverrideStore,
  quizParticipationStore,
  quizPlayerStatsStore,
  quizReportStore,
} from '../repositories/quiz-reports.repository';
import { quizSessionStore } from '../repositories/quiz-session.repository';
import { QuizReportsService } from './quiz-reports.service';

export const QUIZ_REPORTS_LOG = { feature: 'Quiz', title: '🚩 Signalements de questions' };

function memberName(client: Client, userId: string): string | null {
  const guildId = process.env.GUILD_ID;
  const member = guildId ? client.guilds.cache.get(guildId)?.members.cache.get(userId) : undefined;
  if (member) return member.displayName;
  const user = client.users.cache.get(userId);
  return user ? user.globalName ?? user.username : null;
}

export function quizReports(client: Client): QuizReportsService {
  return new QuizReportsService(
    {
      sessions: quizSessionStore,
      reports: quizReportStore,
      overrides: quizOverrideStore,
      participations: quizParticipationStore,
      players: quizPlayerStatsStore,
      rewards: {
        rollTier: () => rollExpeditionTier(EXPEDITION_TIER_CHANCES),
        credit: (userId, receipt, tickets) =>
          peakHuntersGateway.creditGift(userId, receipt, { packs: {}, tickets: tickets as Partial<Record<ExpeditionTier, number>> }),
      },
      snapshots: { applyCorrection: (questionId, choiceText) => QuizConfigRepository.applyCorrection(questionId, choiceText) },
      memberName: userId => memberName(client, userId),
      log: (message, level = 'info') =>
        (level === 'warning' ? LogService.warning(message, QUIZ_REPORTS_LOG) : LogService.info(message, QUIZ_REPORTS_LOG)).catch(() => {}),
      now: () => new Date(),
    },
    { revealHour: QUIZ_REVEAL_HOUR },
  );
}
