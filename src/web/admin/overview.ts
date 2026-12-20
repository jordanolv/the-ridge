import type { BotClient } from '../../bot/client';
import type { DashboardOverview } from '../../features/activity/admin.types';
import UserModel from '../../features/user/models/user.model';

const EMPTY_TOTALS: DashboardOverview['totals'] = { totalMsg: 0, voiceTime: 0, totalDailies: 0, activityPoints: 0 };

export async function loadDashboardOverview(client: BotClient): Promise<DashboardOverview> {
  const [userCount, totals, topActivity] = await Promise.all([
    UserModel.countDocuments(),
    UserModel.aggregate([{
      $group: {
        _id: null,
        totalMsg: { $sum: '$stats.totalMsg' },
        voiceTime: { $sum: '$stats.voiceTime' },
        totalDailies: { $sum: '$stats.totalDailies' },
        activityPoints: { $sum: '$stats.activityPoints' },
      },
    }]),
    UserModel.find().sort({ 'stats.activityPoints': -1 }).limit(5)
      .select('name stats.activityPoints stats.totalMsg stats.voiceTime').lean(),
  ]);

  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const { _id, ...sums } = totals[0] ?? { _id: null, ...EMPTY_TOTALS };

  return {
    guild: guild ? { name: guild.name, memberCount: guild.memberCount } : null,
    userCount,
    totals: { ...EMPTY_TOTALS, ...sums },
    topActivity: topActivity.map((u: any) => ({
      name: u.name,
      activityPoints: u.stats?.activityPoints ?? 0,
      totalMsg: u.stats?.totalMsg ?? 0,
      voiceTime: u.stats?.voiceTime ?? 0,
    })),
  };
}
