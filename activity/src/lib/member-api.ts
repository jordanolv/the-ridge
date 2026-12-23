import type { LeaderboardsSummary, MemberProfileResponse, PartyActionResult, ProfileSummary } from '../../../src/features/activity/profile.types';
import { getJson, postJson } from './http';
import { SAMPLE_LEADERBOARDS, SAMPLE_PROFILE, sampleMemberProfile, samplePartyAction } from './member-sample';
import type { Session } from './session';

export type PartyAction = 'join' | 'leave';

export async function fetchProfile(session: Session): Promise<ProfileSummary> {
  if (session.mode === 'preview') return SAMPLE_PROFILE;
  return getJson<ProfileSummary>('/api/activity/profile', session.accessToken);
}

export async function fetchMemberProfile(session: Session, userId: string): Promise<MemberProfileResponse> {
  if (session.mode === 'preview') return sampleMemberProfile(userId);
  return getJson<MemberProfileResponse>(`/api/activity/members/${encodeURIComponent(userId)}/profile`, session.accessToken);
}

export async function fetchLeaderboards(session: Session): Promise<LeaderboardsSummary> {
  if (session.mode === 'preview') return SAMPLE_LEADERBOARDS;
  return getJson<LeaderboardsSummary>('/api/activity/leaderboards', session.accessToken);
}

export async function changeParticipation(session: Session, partyId: string, action: PartyAction): Promise<PartyActionResult> {
  if (session.mode === 'preview') return samplePartyAction(partyId, action);
  return postJson<PartyActionResult>(`/api/activity/parties/${encodeURIComponent(partyId)}/${action}`, {}, session.accessToken);
}
