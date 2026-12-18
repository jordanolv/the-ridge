import { estimateWeeklySalary } from '../../../shared/economy/salary-estimate';
import { PayrollConfigRepository } from '../../payroll/repositories/payroll-config.repository';
import { PayslipRepository } from '../../payroll/repositories/payslip.repository';
import { UserService } from '../../user/services/user.service';
import type { ActivityUser } from '../activity.types';
import type { ProfileSummary } from '../profile.types';
import { ActivityHomeService } from './activity-home.service';
import { buildProfileSummary, type ProfileAccount } from './activity-profile';
import { ActivityStatsService } from './activity-stats.service';

async function profileAccount(userId: string): Promise<ProfileAccount | null> {
  const account = await UserService.getUserByDiscordId(userId);
  if (!account) return null;
  const stats = account.stats;
  return {
    activityPoints: stats?.activityPoints ?? 0,
    lastWeekActivityPoints: stats?.lastWeekActivityPoints ?? 0,
    dailyStreak: stats?.dailyStreak ?? 0,
    messageHistory: stats?.messageHistory ?? [],
    voiceHistory: stats?.voiceHistory ?? [],
    birthDate: account.infos?.birthDate ?? null,
  };
}

export class ActivityProfileService {
  static async summary(user: ActivityUser): Promise<ProfileSummary> {
    const [home, account, payslip, payroll, estimate, leaderboards] = await Promise.all([
      ActivityHomeService.summary(user),
      profileAccount(user.id),
      PayslipRepository.findLatest(user.id),
      PayrollConfigRepository.get(),
      estimateWeeklySalary(user.id),
      ActivityStatsService.leaderboards(user.id, user.username),
    ]);

    return buildProfileSummary({
      home,
      account,
      payslip,
      threshold: payroll?.enabled ? payroll.qualificationThreshold : null,
      estimate,
      leaderboards,
    });
  }
}
