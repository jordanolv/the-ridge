import { dailyEchoPlan, dailyHeadline } from '../../features/refuge/actions/daily.action';
import { refugeEcho } from '../../features/refuge/actions/refuge-actions.runtime';
import type { RefugeConfig } from '../../features/refuge/refuge.types';
import type { EchoOutcome, RefugeEchoRequest, RefugeEchoService } from '../../features/refuge/services/refuge-echo.service';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';
import type { DailyClaimOutcome } from '../../features/user/services/daily.service';
import { dailyRewardCard, nextStreakMilestone } from '../../features/user/services/daily.view';
import { dailyCardContextOf } from './refuge-daily-card';

export type ActivityDailyEchoOutcome = EchoOutcome | { status: 'skipped'; reason: 'already-announced' };

export function buildActivityDailyEchoRequest(
  config: RefugeConfig,
  userId: string,
  execution: DailyClaimOutcome,
): RefugeEchoRequest | null {
  const streakAnnounced = execution.streakHighlight?.status === 'published' || execution.streakHighlight?.status === 'duplicate';
  const specialReward = Boolean(execution.mountain && !execution.mountain.isDuplicate && execution.mountain.rarity === 'legendary');
  const plan = dailyEchoPlan(config.settings.highlights, {
    streak: execution.status.streak,
    specialReward,
    streakAnnounced,
  });
  if (!plan.echo) return null;

  const { streakMilestones } = dailyCardContextOf(config.settings, false);
  const nextMilestone = nextStreakMilestone(streakMilestones, execution.status.streak);
  const share = dailyRewardCard(execution, { nextMilestone, banner: null });
  return {
    config,
    key: 'daily',
    userId,
    target: 'activityChannelId',
    headline: dailyHeadline(userId, execution.status.streak, plan.streakMilestone, specialReward),
    card: { components: [share.container], componentsV2: true },
    milestone: plan.milestone,
  };
}

export interface ActivityDailyEchoDeps {
  loadConfig(guildId: string): Promise<RefugeConfig>;
  echo: Pick<RefugeEchoService, 'publish'>;
}

const defaultDeps: ActivityDailyEchoDeps = {
  loadConfig: guildId => refugeConfig.load(guildId),
  echo: refugeEcho,
};

export async function publishActivityDailyEcho(
  guildId: string,
  userId: string,
  execution: DailyClaimOutcome,
  deps: ActivityDailyEchoDeps = defaultDeps,
): Promise<ActivityDailyEchoOutcome> {
  try {
    const config = await deps.loadConfig(guildId);
    const request = buildActivityDailyEchoRequest(config, userId, execution);
    if (!request) return { status: 'skipped', reason: 'already-announced' };
    return await deps.echo.publish(request);
  } catch {
    return { status: 'skipped', reason: 'failed' };
  }
}
