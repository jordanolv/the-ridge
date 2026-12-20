import { ScrollText } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardLogEntry, DashboardLogLevel } from '../../../../../src/features/activity/admin.types';
import { fetchAdminLogs } from '../../../lib/admin-api';
import { formatLogTime } from '../../../lib/format';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, Segmented, Skeleton } from '../../ui';

const PAGE_SIZE = 25;

type LevelFilter = 'all' | DashboardLogLevel;

const FILTERS: { id: LevelFilter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'error', label: 'Erreurs' },
  { id: 'warning', label: 'Alertes' },
];

const LEVEL_DOT: Record<DashboardLogLevel, string> = {
  info: 'bg-sky-400',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  error: 'bg-rose-400',
};

type LogsState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      logs: DashboardLogEntry[];
      complete: boolean;
      loadingMore: boolean;
    };

function LogRow({ log }: { log: DashboardLogEntry }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li>
      <button onClick={() => setExpanded(open => !open)} className="flex w-full gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-white/[0.04]">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LEVEL_DOT[log.level]}`} aria-label={log.level} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 truncate text-sm font-semibold">{log.title ?? log.kind ?? 'Log'}</span>
            {log.feature && <span className="text-[11px] font-medium uppercase tracking-wider text-white/40">{log.feature}</span>}
          </span>
          <span className={`mt-0.5 block whitespace-pre-wrap break-words text-xs text-white/60 ${expanded ? '' : 'line-clamp-2'}`}>{log.message}</span>
        </span>
        <span className="shrink-0 text-[11px] text-white/45">{formatLogTime(Date.parse(log.createdAt))}</span>
      </button>
    </li>
  );
}

export function RecentLogsCard({ session }: { session: Session }) {
  const [filter, setFilter] = useState<LevelFilter>('all');
  const [state, setState] = useState<LogsState>({ status: 'loading' });
  const level = filter === 'all' ? undefined : filter;

  const query = useRef(0);

  useEffect(() => {
    const ticket = ++query.current;
    const current = () => ticket === query.current;
    setState({ status: 'loading' });
    fetchAdminLogs(session, { level, limit: PAGE_SIZE })
      .then(page => current() && setState({ status: 'ready', logs: page.logs, complete: page.logs.length < PAGE_SIZE, loadingMore: false }))
      .catch(error => {
        console.error(error);
        if (current()) setState({ status: 'error' });
      });
    return () => {
      query.current++;
    };
  }, [session, level]);

  const loadMore = useCallback(() => {
    if (state.status !== 'ready' || state.complete || state.loadingMore) return;
    const ticket = query.current;
    const current = () => ticket === query.current;
    const before = state.logs[state.logs.length - 1]?.createdAt;
    setState({ ...state, loadingMore: true });
    fetchAdminLogs(session, { level, before, limit: PAGE_SIZE })
      .then(page => {
        if (!current()) return;
        setState(previous =>
          previous.status === 'ready'
            ? { status: 'ready', logs: [...previous.logs, ...page.logs], complete: page.logs.length < PAGE_SIZE, loadingMore: false }
            : previous,
        );
      })
      .catch(() => current() && setState(previous => (previous.status === 'ready' ? { ...previous, loadingMore: false } : previous)));
  }, [session, level, state]);

  return (
    <Card delay={360}>
      <CardTitle icon={<ScrollText size={16} />}>Logs récents</CardTitle>
      <div className="mb-3 overflow-x-auto">
        <Segmented options={FILTERS} value={filter} onChange={setFilter} />
      </div>
      {state.status === 'loading' && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      )}
      {state.status === 'error' && <p className="py-6 text-center text-sm text-white/55">Impossible de charger les logs.</p>}
      {state.status === 'ready' && state.logs.length === 0 && <p className="py-6 text-center text-sm text-white/55">Aucun log pour ce filtre.</p>}
      {state.status === 'ready' && state.logs.length > 0 && (
        <>
          <ul className="-mx-2 flex flex-col divide-y divide-white/[0.05]">
            {state.logs.map(log => (
              <LogRow key={log.id} log={log} />
            ))}
          </ul>
          {!state.complete && (
            <button
              onClick={loadMore}
              disabled={state.loadingMore}
              className="mt-3 w-full rounded-xl border border-white/10 py-2 text-sm font-semibold text-white/70 transition hover:bg-white/5 disabled:opacity-50"
            >
              {state.loadingMore ? 'Chargement…' : 'Plus ancien'}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
