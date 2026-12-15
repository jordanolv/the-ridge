import type { ChallengeMutable, ChallengeRecord, RelayReward } from '../challenge.types';
import { toMutable } from './challenge-record';

export interface Payout {
  id: string;
  source: 'tier' | 'milestone';
  userId: string;
  target: number;
  day: string;
  reward: RelayReward;
}

export const milestonePayoutId = (target: number, userId: string) => `milestone:${target}:${userId}`;

type WithRewards = Pick<ChallengeMutable, 'contributions' | 'milestoneAwards'>;

export function listPayouts(challenge: WithRewards): Payout[] {
  return [
    ...challenge.contributions.map(c => ({
      id: c.proofId, source: 'tier' as const, userId: c.userId, target: c.target, day: c.day, reward: c.reward,
    })),
    ...challenge.milestoneAwards.flatMap(a => a.payouts.map(p => ({
      id: milestonePayoutId(a.target, p.userId), source: 'milestone' as const, userId: p.userId, target: a.target, day: a.day, reward: p.reward,
    }))),
  ];
}

export function findPayout(challenge: WithRewards, id: string): Payout | undefined {
  return listPayouts(challenge).find(p => p.id === id);
}

export function withPayoutReward(challenge: ChallengeRecord, id: string, patch: Partial<RelayReward>): ChallengeMutable {
  const apply = (reward: RelayReward) => ({ ...reward, ...patch });
  return {
    ...toMutable(challenge),
    contributions: challenge.contributions.map(c => (c.proofId === id ? { ...c, reward: apply(c.reward) } : c)),
    milestoneAwards: challenge.milestoneAwards.map(a => ({
      ...a,
      payouts: a.payouts.map(p => (milestonePayoutId(a.target, p.userId) === id ? { ...p, reward: apply(p.reward) } : p)),
    })),
  };
}

export function payoutReason(challenge: Pick<ChallengeRecord, 'title' | 'unit'>, payout: Payout): string {
  const kind = payout.source === 'milestone' ? 'palier de récompense' : 'palier';
  return `Challenge « ${challenge.title} » — ${kind} ${payout.target} ${challenge.unit}`.trimEnd();
}
