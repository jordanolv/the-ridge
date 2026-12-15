import type { MilestoneAward, RelayContribution, RelayMilestone } from '../challenge.types';

const awardedTargets = (awards: MilestoneAward[]) => new Set(awards.map(a => a.target));

export function remainingMilestones(milestones: RelayMilestone[], awards: MilestoneAward[]): RelayMilestone[] {
  const awarded = awardedTargets(awards);
  return milestones.filter(m => !awarded.has(m.target));
}

/** Membres ayant au moins un palier validé, dans l'ordre de leur premier palier. */
export function contributors(contributions: RelayContribution[]): string[] {
  return [...new Set(contributions.map(c => c.userId))];
}

/**
 * Paliers de récompense que la contribution `reaching` atteint pour la première fois. Les
 * bénéficiaires sont figés à cet instant : `contributions` doit déjà contenir `reaching`.
 */
export function awardMilestones(
  milestones: RelayMilestone[],
  awards: MilestoneAward[],
  contributions: RelayContribution[],
  reaching: RelayContribution,
): MilestoneAward[] {
  const beneficiaries = contributors(contributions);
  return remainingMilestones(milestones, awards)
    .filter(m => m.target <= reaching.target)
    .map(m => ({
      target: m.target,
      day: reaching.day,
      proofId: reaching.proofId,
      reachedAt: reaching.validatedAt,
      recapDay: null,
      payouts: beneficiaries.map(userId => ({
        userId,
        reward: { amount: m.reward.money, status: 'pending', claimedAt: null, paidAt: null, error: null },
      })),
    }));
}

/** Le récap revendiqué pour `day` annonce les paliers atteints qu'aucun récap n'a encore annoncés. */
export function assignRecapDay(awards: MilestoneAward[], day: string): MilestoneAward[] {
  return awards.map(a => (a.recapDay ? a : { ...a, recapDay: day }));
}
