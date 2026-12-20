import { useCallback } from 'react';
import { LeaderboardCard } from '../components/stats/LeaderboardCard';
import { Badge, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { fetchLeaderboards } from '../lib/member-api';
import { plural } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';

export function Leaderboards({ session, myId, board }: { session: Session; myId: string; board?: string }) {
  const load = useCallback(() => fetchLeaderboards(session), [session]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Classements"
        subtitle="Le top 10 de chaque classement, et ta place même hors du top."
        aside={resource.status === 'ready' && <Badge className="text-glow-cyan">{plural(resource.data.players, 'membre')}</Badge>}
      />
      {resource.status === 'loading' && <Skeleton className="h-[34rem]" />}
      {resource.status === 'error' && <LoadFailure onRetry={reload} />}
      {resource.status === 'ready' && <LeaderboardCard key={board} boards={resource.data.boards} myId={myId} delay={60} initial={board} />}
    </div>
  );
}
