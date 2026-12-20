import { CalendarCheck, Headphones, MessageSquare, Users } from 'lucide-react';
import { useCallback } from 'react';
import { fetchAdminOverview } from '../../../lib/admin-api';
import { formatDuration, formatNumber } from '../../../lib/format';
import type { Session } from '../../../lib/session';
import { useResource } from '../../../lib/use-resource';
import { Kpi, LoadFailure, Skeleton } from '../../ui';
import { HealthCard } from './HealthCard';
import { RecentLogsCard } from './RecentLogsCard';
import { TopActivityCard } from './TopActivityCard';

export function OverviewSection({ session }: { session: Session }) {
  const load = useCallback(() => fetchAdminOverview(session), [session]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-4">
      {resource.status === 'loading' && (
        <>
          <Skeleton className="h-48" />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </>
      )}
      {resource.status === 'error' && <LoadFailure onRetry={reload} />}
      {resource.status === 'ready' && (
        <>
          <HealthCard health={resource.data.health} onRefresh={reload} />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi
              delay={120}
              icon={<Users size={14} />}
              label="Membres"
              value={formatNumber(resource.data.guild?.memberCount ?? 0)}
              detail={`${formatNumber(resource.data.userCount)} profils en base`}
            />
            <Kpi delay={160} icon={<MessageSquare size={14} />} label="Messages" value={formatNumber(resource.data.totals.totalMsg)} detail="depuis le début" />
            <Kpi delay={200} icon={<Headphones size={14} />} label="Vocal" value={formatDuration(resource.data.totals.voiceTime)} detail="cumulé" />
            <Kpi delay={240} icon={<CalendarCheck size={14} />} label="Dailies" value={formatNumber(resource.data.totals.totalDailies)} detail="récupérés" />
          </div>
        </>
      )}
      <div className={`grid gap-4 ${resource.status === 'ready' ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
        {resource.status === 'ready' && <TopActivityCard top={resource.data.topActivity} />}
        <RecentLogsCard session={session} />
      </div>
    </div>
  );
}
