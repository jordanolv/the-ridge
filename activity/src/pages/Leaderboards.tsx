import { useCallback } from 'react';
import { LeaderboardCard } from '../components/stats/LeaderboardCard';
import { Badge, LoadFailure, Skeleton } from '../components/ui';
import { fetchLeaderboards } from '../lib/member-api';
import { plural } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';

export function Leaderboards({ session, myId, board }: { session: Session; myId: string; board?: string }) {
  const load = useCallback(() => fetchLeaderboards(session), [session]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-4" data-testid="leaderboards-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/55">Le top 10 de chaque classement, et ta place même hors du top.</p>
        {resource.status === 'ready' && <Badge className="text-glow-cyan">{plural(resource.data.players, 'membre')}</Badge>}
      </div>
      {resource.status === 'loading' && <Skeleton className="h-[34rem]" />}
      {resource.status === 'error' && <LoadFailure onRetry={reload} />}
      {resource.status === 'ready' && <LeaderboardCard key={board} boards={resource.data.boards} myId={myId} delay={60} initial={board} />}
    </div>
  );
}
