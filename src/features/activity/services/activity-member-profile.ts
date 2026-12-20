import type { ActivityUser, HomeSummary } from '../activity.types';
import type { LeaderboardsSummary, MemberProfile, MemberProfileResponse } from '../profile.types';
import { findVisibleMember, type ActivityMembers } from './activity-members';
import { ranksOf } from './activity-profile';

export interface MemberProfileDeps {
  members: ActivityMembers;
  home(member: ActivityUser): Promise<HomeSummary>;
  leaderboards(member: ActivityUser): Promise<LeaderboardsSummary>;
}

export function buildMemberProfile(home: HomeSummary, leaderboards: LeaderboardsSummary): MemberProfile {
  const { profile, peakHunters } = home;
  return {
    user: home.user,
    level: profile ? { level: profile.level, xp: profile.xp } : null,
    streak: profile?.streak ?? 0,
    collection: { owned: peakHunters.owned, total: peakHunters.total, byRarity: peakHunters.byRarity },
    ranks: ranksOf(leaderboards),
  };
}

export class ActivityMemberProfileService {
  constructor(private readonly deps: MemberProfileDeps) {}

  async summary(viewer: ActivityUser, requestedId: unknown): Promise<MemberProfileResponse> {
    const member = await findVisibleMember(this.deps.members, viewer, requestedId);
    if (!member) return { member: null, notice: 'member-unavailable' };
    const [home, leaderboards] = await Promise.all([this.deps.home(member), this.deps.leaderboards(member)]);
    return { member: buildMemberProfile(home, leaderboards), notice: null };
  }
}
