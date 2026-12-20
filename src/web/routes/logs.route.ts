import { Router, Request, Response } from 'express';
import { BotClient } from '../../bot/client';
import BotLogModel from '../../shared/logs/bot-log.model';
import UserModel from '../../features/user/models/user.model';
import { requireAdmin } from '../auth';
import { clampInt, queryDashboardLogs } from '../admin/logs';

const MAX_DAYS = 90;

export default function logsRoute(client: BotClient): Router {
  const router = Router();

  router.get('/api/admin/logs', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await queryDashboardLogs(client, req.query));
  });

  router.get('/api/admin/logs/economy', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    const days = clampInt(req.query.days, 30, MAX_DAYS);
    const since = new Date(Date.now() - days * 86_400_000);
    const match = { kind: 'economy', createdAt: { $gte: since } };
    const sumIf = (cond: object) => ({ $sum: { $cond: [cond, '$amount', 0] } });
    const flows = {
      mint: sumIf({ $eq: ['$flow', 'mint'] }),
      burn: sumIf({ $eq: ['$flow', 'burn'] }),
      transfer: sumIf({ $and: [{ $eq: ['$flow', 'transfer'] }, { $gt: ['$amount', 0] }] }),
      count: { $sum: 1 },
    };

    const [byDay, byReason, supply, holders] = await Promise.all([
      BotLogModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Europe/Paris' } },
            ...flows,
          },
        },
        { $sort: { _id: -1 } },
      ]),
      BotLogModel.aggregate([
        { $match: match },
        { $group: { _id: { reason: '$title', flow: '$flow' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      UserModel.aggregate([{ $group: { _id: null, total: { $sum: '$profil.money' } } }]),
      UserModel.find({ 'profil.money': { $gt: 0 } }).select('profil.money').lean(),
    ]);

    // Percentiles calcules en JS plutot qu'avec $percentile : l'effectif est petit et
    // l'operateur demande MongoDB 7+.
    const balances = holders.map((u) => u.profil?.money ?? 0).sort((a, b) => a - b);
    const at = (q: number) => (balances.length ? balances[Math.min(balances.length - 1, Math.floor(q * balances.length))] : 0);
    const totalHeld = balances.reduce((sum, v) => sum + v, 0);
    const topCount = Math.max(1, Math.round(balances.length * 0.1));
    const topShare = totalHeld ? balances.slice(-topCount).reduce((sum, v) => sum + v, 0) / totalHeld : 0;

    res.json({
      days,
      supply: supply[0]?.total ?? 0,
      distribution: {
        holders: balances.length,
        median: at(0.5),
        p90: at(0.9),
        max: balances[balances.length - 1] ?? 0,
        min: balances[0] ?? 0,
        topDecileShare: topShare,
      },
      byDay: byDay.map((d) => ({ date: d._id, mint: d.mint, burn: d.burn, transfer: d.transfer, count: d.count })),
      byReason: byReason.map((r) => ({
        reason: r._id.reason ?? 'inconnu',
        flow: r._id.flow ?? 'mint',
        total: r.total,
        count: r.count,
      })),
    });
  });

  return router;
}
