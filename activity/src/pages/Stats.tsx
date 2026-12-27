import { Flame, Headphones, MessageSquare, PartyPopper } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import type { StatScope, StatTotal, StatsGranularity, StatsPeriod, StatsSummary } from '../../../src/features/activity/activity.types';
import { ColumnChart } from '../components/stats/ColumnChart';
import { GamesCard } from '../components/stats/GamesCard';
import { LeaderboardCard } from '../components/stats/LeaderboardCard';
import { StatsFilters } from '../components/stats/StatsFilters';
import { SectionTabs, type SectionTab } from '../components/SectionTabs';
import { Card, CardTitle, Kpi, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { fetchStats, fetchStatsMembers } from '../lib/api';
import { formatBucket, formatCompact, formatDuration, formatNumber, formatStat, plural } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import { STATS_LEADERBOARDS_SECTION, STATS_VIEW_ID } from '../lib/view-redirects';
import type { Navigate } from '../views/view';
import { Leaderboards } from './Leaderboards';

const TOTAL_ICONS: Record<string, ReactNode> = {
  messages: <MessageSquare size={14} />,
  voice: <Headphones size={14} />,
  streak: <Flame size={14} />,
  parties: <PartyPopper size={14} />,
};

const VOICE_COLOR = '#67e8f9';
const MESSAGES_COLOR = '#a78bfa';

const PERIOD_SPAN: Record<Exclude<StatsPeriod, 'all'>, string> = { '7d': '7 derniers jours', '30d': '30 derniers jours' };
const PER_BUCKET: Record<StatsGranularity, string> = { day: 'par jour', week: 'par semaine', month: 'par mois' };
const SCOPE_HINT: Record<Exclude<StatScope, 'period'>, string> = { lifetime: 'depuis toujours', current: 'en cours' };

interface StatsFilter {
  userId: string;
  period: StatsPeriod;
}

function kpiValue(total: StatTotal): string {
  if (total.unit === 'seconds') return formatStat(total.value, total.unit);
  if (total.unit === 'days') return `${formatNumber(total.value)} j`;
  return formatNumber(total.value);
}

function chartSpan(stats: StatsSummary): string {
  if (stats.period !== 'all') return PERIOD_SPAN[stats.period];
  return stats.granularity === 'day' ? 'Depuis toujours' : `Depuis ${formatBucket(stats.buckets[0], 'month')}`;
}

function scopeHint(total: StatTotal, period: StatsPeriod): string | null {
  if (total.scope === 'period' || (total.scope === 'lifetime' && period === 'all')) return null;
  return SCOPE_HINT[total.scope];
}

function rankLabel(total: StatTotal, players: number): ReactNode {
  if (total.value === 0) return total.scope === 'period' ? 'Rien sur la période' : 'Pas encore classé';
  return (
    <span>
      <span className="font-semibold text-white/85">{total.rank === 1 ? '1er' : `${total.rank}e`}</span> sur {formatNumber(players)} membres
    </span>
  );
}

function KpiDetail({ total, stats }: { total: StatTotal; stats: StatsSummary }) {
  const hint = scopeHint(total, stats.period);
  return (
    <>
      {rankLabel(total, stats.players)}
      {hint && <span className="mt-0.5 block text-xs text-white/35">{hint}</span>}
    </>
  );
}

function ActivityChart({ title, icon, delay, span, children, total, average }: { title: string; icon: ReactNode; delay: number; span: string; children: ReactNode; total: string; average: string }) {
  return (
    <Card delay={delay} className="min-w-0">
      <CardTitle icon={icon} aside={<span className="text-xs text-white/45">{span}</span>}>
        {title}
      </CardTitle>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="text-3xl font-black tracking-tight">{total}</p>
        <p className="text-sm text-white/50">{average} en moyenne</p>
      </div>
      {children}
    </Card>
  );
}

function StatsContent({ stats }: { stats: StatsSummary }) {
  const voiceTotal = stats.voice.reduce((sum, v) => sum + v, 0);
  const messagesTotal = stats.messages.reduce((sum, v) => sum + v, 0);
  const hours = stats.voice.map(seconds => seconds / 3600);
  const span = chartSpan(stats);
  const per = PER_BUCKET[stats.granularity];
  const periodScoped = stats.period !== 'all';
  const periodLabel = stats.period === 'all' ? undefined : `Sur les ${PERIOD_SPAN[stats.period]}`;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {stats.totals.map((total, index) => (
          <Kpi key={total.id} delay={60 + index * 60} icon={TOTAL_ICONS[total.id]} label={total.label} value={kpiValue(total)} detail={<KpiDetail total={total} stats={stats} />} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ActivityChart title="Vocal" icon={<Headphones size={16} />} delay={300} span={span} total={formatDuration(voiceTotal)} average={`${formatDuration(voiceTotal / stats.voice.length)} ${per}`}>
          <ColumnChart days={stats.buckets} granularity={stats.granularity} values={hours} color={VOICE_COLOR} formatTick={h => `${formatCompact(h)} h`} describe={i => formatDuration(stats.voice[i])} />
        </ActivityChart>
        <ActivityChart title="Messages" icon={<MessageSquare size={16} />} delay={360} span={span} total={formatNumber(messagesTotal)} average={`${formatNumber(messagesTotal / stats.messages.length)} ${per}`}>
          <ColumnChart days={stats.buckets} granularity={stats.granularity} values={stats.messages} color={MESSAGES_COLOR} formatTick={formatCompact} describe={i => plural(stats.messages[i], 'message')} />
        </ActivityChart>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <LeaderboardCard
          boards={stats.leaderboards}
          myId={stats.member.id}
          markLabel={stats.member.self ? 'toi' : null}
          periodLabel={periodLabel}
          delay={420}
        />
        <GamesCard games={stats.games} self={stats.member.self} note={periodScoped ? 'depuis toujours' : undefined} delay={480} />
      </div>
    </>
  );
}

function StatsSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </>
  );
}

type StatsSection = 'activity' | typeof STATS_LEADERBOARDS_SECTION;

const SECTIONS: readonly SectionTab<StatsSection>[] = [
  { id: 'activity', emoji: '📊', label: 'Stats' },
  { id: STATS_LEADERBOARDS_SECTION, emoji: '🏆', label: 'Classements' },
];

const statsSection = (value: string | undefined): StatsSection => SECTIONS.find(section => section.id === value)?.id ?? 'activity';

export function Stats({ session, myId, params, navigate }: { session: Session; myId: string; params: Record<string, string>; navigate: Navigate }) {
  const section = statsSection(params.section);
  const [filter, setFilter] = useState<StatsFilter>({ userId: myId, period: '30d' });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Stats & classements" subtitle="L'activité, les classements et les jeux des membres." />
      <SectionTabs label="Stats & classements" tabs={SECTIONS} active={section} onSelect={next => navigate(STATS_VIEW_ID, { section: next })} />
      <div key={section} className="animate-fade-in">
        {section === 'activity' ? <StatsActivity session={session} myId={myId} filter={filter} onFilter={setFilter} /> : <Leaderboards session={session} myId={myId} board={params.board} />}
      </div>
    </div>
  );
}

function StatsActivity({ session, myId, filter, onFilter }: { session: Session; myId: string; filter: StatsFilter; onFilter: (update: (current: StatsFilter) => StatsFilter) => void }) {
  const load = useCallback(() => fetchStats(session, filter), [session, filter]);
  const { resource, reload, pending } = useResource(load);
  const loadMembers = useCallback(() => fetchStatsMembers(session).then(list => list.members), [session]);
  const { resource: members } = useResource(loadMembers);

  const memberList = members.status === 'ready' ? members.data : members.status === 'error' ? [] : null;
  const shown = resource.status === 'ready' ? resource.data : null;
  const selected =
    memberList?.find(member => member.id === filter.userId) ??
    (shown?.member.id === filter.userId ? shown.member : { id: filter.userId, displayName: filter.userId === myId ? 'Toi' : 'Membre' });
  const outdated = shown !== null && (shown.member.id !== filter.userId || shown.period !== filter.period);

  return (
    <div className="flex flex-col gap-5">
      <StatsFilters
        members={memberList}
        selected={selected}
        myId={myId}
        period={filter.period}
        onMember={userId => onFilter(current => ({ ...current, userId }))}
        onPeriod={period => onFilter(current => ({ ...current, period }))}
      />
      {resource.status === 'loading' && <StatsSkeleton />}
      {(resource.status === 'error' || (outdated && !pending)) && <LoadFailure onRetry={reload} />}
      {shown && !(outdated && !pending) && (
        <div aria-busy={pending} className={`flex flex-col gap-5 transition-opacity ${pending ? 'opacity-60 delay-300 duration-300' : 'duration-150'}`}>
          <StatsContent stats={shown} />
        </div>
      )}
    </div>
  );
}
