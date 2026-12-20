import UserModel from '../../features/user/models/user.model';
import BotLogModel from '../../shared/logs/bot-log.model';
import type { EconomyOverviewView } from './admin-parity.types';
import { clampInt } from './logs';

const MAX_ECONOMY_DAYS = 90;

export async function loadEconomyOverview(rawDays: unknown): Promise<EconomyOverviewView> {
  const days = clampInt(rawDays, 30, MAX_ECONOMY_DAYS);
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

  // Percentiles calculés en JS plutôt qu'avec $percentile : l'opérateur demande MongoDB 7+.
  const balances = holders.map((u) => u.profil?.money ?? 0).sort((a, b) => a - b);
  const at = (q: number) => (balances.length ? balances[Math.min(balances.length - 1, Math.floor(q * balances.length))] : 0);
  const totalHeld = balances.reduce((sum, v) => sum + v, 0);
  const topCount = Math.max(1, Math.round(balances.length * 0.1));
  const topShare = totalHeld ? balances.slice(-topCount).reduce((sum, v) => sum + v, 0) / totalHeld : 0;

  return {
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
  };
}
