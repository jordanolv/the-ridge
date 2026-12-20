import type { HomeSummary, Leaderboard, LeaderboardId, PartyCard, StatUnit } from './activity.types';

export interface LeaderboardsSummary {
  players: number;
  boards: Leaderboard[];
}

export interface PayslipSummary {
  paidAt: number;
  points: number;
  rank: number;
  headcount: number;
  base: number;
  variable: number;
  total: number;
}

export interface SalarySummary {
  last: PayslipSummary | null;
  /** Points à atteindre dans la semaine pour être payé ; `null` si la paie n'est pas réglée. */
  threshold: number | null;
  /** Ce que la semaine en cours rapporterait si elle s'arrêtait maintenant ; `null` hors paie ou non qualifié. */
  estimate: { amount: number; rank: number; qualified: number } | null;
}

export interface WeekActivity {
  startedOn: string;
  points: number;
  lastWeekPoints: number;
  messages: number;
  voiceSeconds: number;
}

export interface ProfileRank {
  id: LeaderboardId;
  label: string;
  unit: StatUnit;
  value: number;
  rank: number | null;
}

export interface ProfileSummary {
  user: HomeSummary['user'];
  profile: HomeSummary['profile'];
  peakHunters: HomeSummary['peakHunters'];
  salary: SalarySummary;
  week: WeekActivity | null;
  streak: { days: number; since: string | null };
  birthday: { day: number; month: number; daysUntil: number } | null;
  ranks: { players: number; entries: ProfileRank[] };
}

/** Ce qu'un membre voit du profil d'un autre : ni solde, ni salaire, ni anniversaire. */
export interface MemberProfile {
  user: HomeSummary['user'];
  level: { level: number; xp: { current: number; required: number } } | null;
  streak: number;
  collection: Pick<HomeSummary['peakHunters'], 'owned' | 'total' | 'byRarity'>;
  ranks: ProfileSummary['ranks'];
}

export type MemberProfileResponse = { member: MemberProfile; notice: null } | { member: null; notice: 'member-unavailable' };

export type PartyActionFailure = 'not-found' | 'forbidden' | 'ended' | 'full' | 'already-joined' | 'not-joined';

export type PartyActionResult = { ok: true; party: PartyCard } | { ok: false; reason: PartyActionFailure };
