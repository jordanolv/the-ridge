import { toZonedTime } from 'date-fns-tz';
import type { SalaryOverview } from '../../../shared/economy/salary-overview';
import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';
import { dailyTotals, parisDays } from '../../user/services/profile-card/engine/series';
import type { HomeSummary } from '../activity.types';
import type { LeaderboardsSummary, ProfileSummary, SalarySummary } from '../profile.types';

const DAY_MS = 86_400_000;

export interface ProfileAccount {
  activityPoints: number;
  lastWeekActivityPoints: number;
  dailyStreak: number;
  messageHistory: { date: Date; count: number }[];
  voiceHistory: { date: Date; time: number }[];
  birthDate: Date | null;
}

export interface ProfileSources {
  home: HomeSummary;
  account: ProfileAccount | null;
  salary: SalaryOverview;
  leaderboards: LeaderboardsSummary;
}

const parisMidnight = (ymd: string) => {
  const [year, month, day] = ymd.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};

/** Du lundi (Paris) à aujourd'hui inclus : la fenêtre des `activityPoints`, remis à zéro chaque lundi. */
function daysIntoWeek(now: Date): number {
  return ((new Date(parisMidnight(toParisDayYMD(now))).getUTCDay() + 6) % 7) + 1;
}

const sum = (totals: { total: number }[]) => totals.reduce((total, day) => total + day.total, 0);

function weekActivity(account: ProfileAccount, now: Date): ProfileSummary['week'] {
  const days = daysIntoWeek(now);
  return {
    startedOn: toParisDayYMD(parisDays(days, now)[0]),
    points: Math.round(account.activityPoints),
    lastWeekPoints: Math.round(account.lastWeekActivityPoints),
    messages: sum(dailyTotals(account.messageHistory.map(m => ({ date: m.date, amount: m.count })), days, now)),
    voiceSeconds: Math.round(sum(dailyTotals(account.voiceHistory.map(v => ({ date: v.date, amount: v.time })), days, now))),
  };
}

/** Comme `/me` : la série compte aujourd'hui, elle a donc commencé il y a `streak - 1` jours. */
function streakOf(account: ProfileAccount | null, now: Date): ProfileSummary['streak'] {
  const days = account?.dailyStreak ?? 0;
  return { days, since: days > 0 ? toParisDayYMD(parisDays(days, now)[0]) : null };
}

export function birthdayOf(birthDate: Date | null, now: Date): ProfileSummary['birthday'] {
  if (!birthDate) return null;
  const zoned = toZonedTime(new Date(birthDate), PARIS_TZ);
  const month = zoned.getMonth() + 1;
  const day = zoned.getDate();

  const today = parisMidnight(toParisDayYMD(now));
  const year = new Date(today).getUTCFullYear();
  let next = Date.UTC(year, month - 1, day);
  if (next < today) next = Date.UTC(year + 1, month - 1, day);
  return { day, month, daysUntil: Math.round((next - today) / DAY_MS) };
}

function salaryOf({ lastPayslip: payslip, threshold, estimate }: SalaryOverview): SalarySummary {
  return {
    last: payslip
      ? {
          paidAt: new Date(payslip.paidAt).getTime(),
          points: Math.round(payslip.points),
          rank: payslip.rank,
          headcount: payslip.headcount,
          base: payslip.base,
          variable: payslip.variable,
          total: payslip.total,
        }
      : null,
    threshold,
    estimate: estimate ? { amount: estimate.estimate, rank: estimate.rank, qualified: estimate.qualified } : null,
  };
}

export const ranksOf = (leaderboards: LeaderboardsSummary): ProfileSummary['ranks'] => ({
  players: leaderboards.players,
  entries: leaderboards.boards.map(board => ({
    id: board.id,
    label: board.label,
    unit: board.unit,
    value: board.me?.value ?? 0,
    rank: board.me?.rank ?? null,
  })),
});

export function buildProfileSummary(sources: ProfileSources, now = new Date()): ProfileSummary {
  const { home, account, leaderboards } = sources;
  return {
    user: home.user,
    profile: home.profile,
    peakHunters: home.peakHunters,
    salary: salaryOf(sources.salary),
    week: account ? weekActivity(account, now) : null,
    streak: streakOf(account, now),
    birthday: birthdayOf(account?.birthDate ?? null, now),
    ranks: ranksOf(leaderboards),
  };
}
