import type { RefugeHighlights } from '../refuge.types';
import { textCard } from '../services/refuge-card';
import type { RefugeActionSources } from './refuge-action.sources';
import type { RefugeAction } from './refuge-action.runner';
import { days } from './refuge-format';

export type DailyEchoPlan = { echo: false } | { echo: true; streakMilestone: boolean; milestone: boolean };

/** Un palier de série déjà annoncé par la Vie du serveur ne donne pas de second message public. */
export function dailyEchoPlan(highlights: RefugeHighlights, streak: number, specialReward: boolean): DailyEchoPlan {
  const streakMilestone = highlights.dailyStreakMilestones.includes(streak);
  if (streakMilestone && highlights.enabled && highlights.dailyStreakEnabled) return { echo: false };
  return { echo: true, streakMilestone, milestone: streakMilestone || specialReward };
}

function dailyHeadline(userId: string, streak: number, streakMilestone: boolean, specialReward: boolean): string {
  if (streakMilestone) return `🔥 <@${userId}> atteint **${streak} jours** de série et récupère son daily !`;
  if (specialReward) return `🌟 <@${userId}> décroche une montagne légendaire avec son daily !`;
  return `🎁 <@${userId}> a récupéré son daily`;
}

export const dailyAction = (sources: Pick<RefugeActionSources, 'claimDaily'>): RefugeAction => async ({ requester, settings }) => {
  const claim = await sources.claimDaily(requester);
  if (claim.status === 'refused') return { reply: textCard(claim.message) };

  const reply = { ...claim.card, content: `🔥 Série actuelle : **${days(claim.streak)}**` };
  const plan = dailyEchoPlan(settings.highlights, claim.streak, claim.specialReward);
  if (!plan.echo) return { reply };
  return {
    reply,
    echo: {
      target: 'activityChannelId',
      headline: dailyHeadline(requester.user.id, claim.streak, plan.streakMilestone, claim.specialReward),
      card: claim.card,
      milestone: plan.milestone,
    },
  };
};
