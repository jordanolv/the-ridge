import type { Request, Response, Router } from 'express';
import type { BotClient } from '../../bot/client';
import type { QuizReportsService } from '../../features/quiz/services/quiz-reports.service';
import { quizReports } from '../../features/quiz/services/quiz-reports.runtime';
import { sendAdminResult } from '../admin/admin-result';
import { activityUser } from './activity/activity-endpoints';

export interface QuizReportsRouteDeps {
  guildId: () => string | null;
  service: () => Pick<QuizReportsService, 'view' | 'correct' | 'disable' | 'ignore'>;
}

export function quizReportsRouteDeps(client: BotClient): QuizReportsRouteDeps {
  return { guildId: () => process.env.GUILD_ID ?? null, service: () => quizReports(client) };
}

export function registerQuizReportsRoutes(router: Router, base: string, deps: QuizReportsRouteDeps): void {
  function guildOf(res: Response): string | null {
    const guildId = deps.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  router.get(base, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (guildId) res.json(await deps.service().view(guildId));
  });

  router.post(`${base}/:questionId/correct`, async (req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    const questionId = String(req.params.questionId);
    const { choice, catchUp, sessionId } = req.body ?? {};
    sendAdminResult(res, await deps.service().correct(guildId, questionId, choice, catchUp === true, activityUser(res).id, sessionId));
  });

  router.post(`${base}/:questionId/disable`, async (req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await deps.service().disable(guildId, String(req.params.questionId), activityUser(res).id, req.body?.sessionId));
  });

  router.post(`${base}/:questionId/ignore`, async (req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await deps.service().ignore(guildId, String(req.params.questionId), activityUser(res).id));
  });
}
