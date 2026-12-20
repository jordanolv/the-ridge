import type {
  ActivityUser,
  LeaderboardEntry,
  LeaderboardId,
  ScopedLeaderboard,
  StatScope,
  StatTotal,
  StatUnit,
  StatsMember,
  StatsMembers,
  StatsSummary,
} from '../activity.types';
import type { LeaderboardsSummary } from '../profile.types';
import { mongoStatsSource, type DailyHistory, type RankedField, type RankedRow, type StatsAccount, type StatsSource } from './activity-stats.source';
import { gameScores } from './game-scores';
import { bucketTotals, firstDate, parseStatsPeriod, periodStart, statsTimeline, sumSince } from './stats-period';

const TOP = 10;
const SNOWFLAKE = /^\d{17,20}$/;

export interface StatsMemberDirectory {
  /** Un membre du serveur (pas un bot), ou `null`. */
  find(userId: string): Promise<StatsMember | null>;
  list(): Promise<StatsMember[]>;
}

export interface ActivityStatsDeps {
  source: StatsSource;
  members: StatsMemberDirectory;
}

export type StatsRefusal = { status: 400 | 403 | 404; error: string };

type TargetMember = { member: StatsMember; self: boolean } | StatsRefusal;

interface RankedStat {
  id: string;
  label: string;
  unit: StatUnit;
  field: RankedField;
  read: (account: StatsAccount | null) => number;
  /** Historique journalier qui permet de restreindre le chiffre à la période. */
  history?: DailyHistory;
  scope: Exclude<StatScope, 'period'>;
}

const MESSAGES = { unit: 'messages', field: 'stats.totalMsg', read: a => a?.totalMsg ?? 0, history: 'messages', scope: 'lifetime' } satisfies Partial<RankedStat>;
const VOICE = { unit: 'seconds', field: 'stats.voiceTime', read: a => a?.voiceTime ?? 0, history: 'voice', scope: 'lifetime' } satisfies Partial<RankedStat>;
const STREAK = { unit: 'days', field: 'stats.dailyStreak', read: a => a?.dailyStreak ?? 0, scope: 'current' } satisfies Partial<RankedStat>;

const TOTALS: RankedStat[] = [
  { id: 'messages', label: 'Messages', ...MESSAGES },
  { id: 'voice', label: 'En vocal', ...VOICE },
  { id: 'streak', label: 'Série', ...STREAK },
  { id: 'parties', label: 'Soirées', unit: 'parties', field: 'stats.partyParticipated', read: a => a?.partyParticipated ?? 0, scope: 'lifetime' },
];

const LEADERBOARDS: (RankedStat & { id: LeaderboardId })[] = [
  { id: 'weekly', label: 'Semaine', unit: 'points', field: 'stats.activityPoints', read: a => a?.activityPoints ?? 0, scope: 'current' },
  { id: 'voice', label: 'Vocal', ...VOICE },
  { id: 'messages', label: 'Messages', ...MESSAGES },
  { id: 'streak', label: 'Série', ...STREAK },
];

export const statsMember = (id: string, displayName: string): StatsMember => ({ id, displayName, avatarUrl: `/api/activity/avatar/${id}` });

/** Les ex æquo partagent un rang, comme `rankBy` : 1 + le nombre de joueurs strictement devant. */
function ranked(rows: RankedRow[]): LeaderboardEntry[] {
  return rows.map((row, index) => ({ ...row, rank: 1 + rows.slice(0, index).filter(other => other.value > row.value).length }));
}

const rankAmong = (rows: RankedRow[], value: number) => 1 + rows.filter(row => row.value > value).length;

const historyOf = (account: StatsAccount | null, history: DailyHistory) => (history === 'messages' ? account?.messageHistory : account?.voiceHistory) ?? [];

class Standings {
  private readonly periodRows = new Map<DailyHistory, Promise<RankedRow[]>>();

  constructor(
    private readonly source: StatsSource,
    private readonly account: StatsAccount | null,
    private readonly since: Date | null,
  ) {}

  private rowsSince(history: DailyHistory, since: Date): Promise<RankedRow[]> {
    let rows = this.periodRows.get(history);
    if (!rows) {
      rows = this.source.historyTotalsSince(history, since);
      this.periodRows.set(history, rows);
    }
    return rows;
  }

  async of(stat: RankedStat): Promise<{ value: number; rank: number; scope: StatScope }> {
    if (stat.history && this.since) {
      const value = sumSince(historyOf(this.account, stat.history), this.since);
      return { value, rank: rankAmong(await this.rowsSince(stat.history, this.since), value), scope: 'period' };
    }
    const value = stat.read(this.account);
    return { value, rank: await this.source.rankBy(stat.field, value), scope: stat.scope };
  }

  async top(stat: RankedStat): Promise<RankedRow[]> {
    if (stat.history && this.since) return (await this.rowsSince(stat.history, this.since)).slice(0, TOP);
    return this.source.topBy(stat.field, TOP);
  }

  async total(stat: RankedStat): Promise<StatTotal> {
    return { id: stat.id, label: stat.label, unit: stat.unit, ...(await this.of(stat)) };
  }

  async leaderboard(stat: RankedStat & { id: LeaderboardId }, member: { id: string; name: string }): Promise<ScopedLeaderboard> {
    const [top, mine] = await Promise.all([this.top(stat), this.of(stat)]);
    return {
      id: stat.id,
      label: stat.label,
      unit: stat.unit,
      scope: mine.scope,
      entries: ranked(top),
      me: mine.value > 0 ? { rank: mine.rank, userId: member.id, name: member.name, value: mine.value } : null,
    };
  }

  async mountains(member: { id: string; name: string }): Promise<ScopedLeaderboard> {
    const sizes = await this.source.collectionSizes();
    const names = await this.source.namesOf(sizes.slice(0, TOP).map(s => s.userId));
    const mine = sizes.find(s => s.userId === member.id)?.total ?? 0;

    return {
      id: 'mountains',
      label: 'Peak Hunters',
      unit: 'mountains',
      scope: 'lifetime',
      entries: ranked(sizes.slice(0, TOP).map(s => ({ userId: s.userId, name: names.get(s.userId) ?? 'Joueur', value: s.total }))),
      me: mine > 0 ? { rank: 1 + sizes.filter(s => s.total > mine).length, userId: member.id, name: member.name, value: mine } : null,
    };
  }

  leaderboards(member: { id: string; name: string }): Promise<ScopedLeaderboard[]> {
    return Promise.all([...LEADERBOARDS.map(stat => this.leaderboard(stat, member)), this.mountains(member)]);
  }
}

export class ActivityStatsService {
  constructor(private readonly deps: ActivityStatsDeps) {}

  /** Classements depuis toujours, sans filtre : ceux du profil. */
  static async leaderboards(userId: string, fallbackName: string): Promise<LeaderboardsSummary> {
    const account = await mongoStatsSource.account(userId);
    const standings = new Standings(mongoStatsSource, account, null);
    const [players, boards] = await Promise.all([mongoStatsSource.countUsers(), standings.leaderboards({ id: userId, name: account?.name ?? fallbackName })]);
    return { players, boards };
  }

  /** Les membres du serveur qui ont un compte ; rien pour qui n'est pas sur le serveur. */
  async members(viewer: ActivityUser): Promise<StatsMembers> {
    const { members, source } = this.deps;
    if (!(await members.find(viewer.id).catch(() => null))) return { members: [] };
    const listed = await members.list().catch(() => []);
    const accounts = await source.namesOf(listed.map(member => member.id));
    return {
      members: listed
        .filter(member => member.id === viewer.id || accounts.has(member.id))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' })),
    };
  }

  async summary(viewer: ActivityUser, query: { userId?: unknown; period?: unknown }): Promise<StatsSummary | StatsRefusal> {
    const period = parseStatsPeriod(query.period);
    if (!period) return { status: 400, error: 'Période inconnue : 7d, 30d ou all' };
    const target = await this.target(viewer, query.userId);
    if ('error' in target) return target;

    const { source } = this.deps;
    const now = new Date();
    const account = await source.account(target.member.id);
    const standings = new Standings(source, account, periodStart(period, now));
    const timeline = statsTimeline(period, firstDate(historyOf(account, 'messages'), historyOf(account, 'voice')), now);

    const [players, totals, leaderboards] = await Promise.all([
      source.countUsers(),
      Promise.all(TOTALS.map(stat => standings.total(stat))),
      standings.leaderboards({ id: target.member.id, name: account?.name ?? target.member.displayName }),
    ]);

    return {
      period,
      member: { ...target.member, self: target.self },
      players,
      totals,
      buckets: timeline.buckets,
      granularity: timeline.granularity,
      voice: bucketTotals(historyOf(account, 'voice'), timeline),
      messages: bucketTotals(historyOf(account, 'messages'), timeline),
      leaderboards,
      games: gameScores(account?.arcade),
    };
  }

  private async target(viewer: ActivityUser, requestedId: unknown): Promise<TargetMember> {
    if (requestedId === undefined || requestedId === '' || requestedId === viewer.id) {
      return { member: statsMember(viewer.id, viewer.displayName), self: true };
    }
    if (typeof requestedId !== 'string' || !SNOWFLAKE.test(requestedId)) return { status: 400, error: 'Identifiant de membre invalide' };

    const { members } = this.deps;
    const [viewerMember, member] = await Promise.all([members.find(viewer.id), members.find(requestedId)]).catch(() => [null, null]);
    if (!viewerMember) return { status: 403, error: 'Réservé aux membres du serveur' };
    if (!member) return { status: 404, error: 'Membre introuvable sur le serveur' };
    return { member, self: false };
  }
}
