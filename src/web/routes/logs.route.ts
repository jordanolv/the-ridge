import { Router, Request, Response } from 'express';
import { BotClient } from '../../bot/client';
import { requireAdmin } from '../auth';
import { loadEconomyOverview } from '../admin/economy';
import { queryDashboardLogs } from '../admin/logs';

export default function logsRoute(client: BotClient): Router {
  const router = Router();

  router.get('/api/admin/logs', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await queryDashboardLogs(client, req.query));
  });

  router.get('/api/admin/logs/economy', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await loadEconomyOverview(req.query.days));
  });

  return router;
}
