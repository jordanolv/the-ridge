import { RefreshCw, ScrollText, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DashboardLogEntry, DashboardLogLevel } from '../../../../../src/features/activity/admin.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, Skeleton } from '../../ui';
import { ActionButton, Input, NoticeBanner, Select, useNotice } from '../shared/AdminControls';

const PAGE_SIZE = 50;

const LEVEL_COLORS: Record<DashboardLogLevel, string> = {
  info: 'text-white/85',
  success: 'text-emerald-300',
  warning: 'text-amber-200',
  error: 'text-rose-300',
};

const LEVEL_DOT: Record<DashboardLogLevel, string> = {
  info: 'bg-sky-400',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  error: 'bg-rose-400',
};

export function LogsSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [level, setLevel] = useState<DashboardLogLevel | ''>('');
  const [feature, setFeature] = useState('');
  const [kind, setKind] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [features, setFeatures] = useState<string[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [logs, setLogs] = useState<DashboardLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const ticketRef = useRef(0);

  const load = useCallback(
    async (append = false, cursor?: string) => {
      const ticket = ++ticketRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const page = await api.logs({
          level,
          feature: feature || undefined,
          kind: kind || undefined,
          q: appliedSearch || undefined,
          before: append ? cursor : undefined,
          limit: PAGE_SIZE,
        });
        if (ticket !== ticketRef.current) return;
        setFeatures(page.filters.features);
        setKinds(page.filters.kinds);
        setLogs((prev) => (append ? [...prev, ...page.logs] : page.logs));
        setHasMore(page.logs.length >= PAGE_SIZE);
      } catch (error) {
        if (ticket !== ticketRef.current) return;
        notify('error', errorText(error));
      } finally {
        if (ticket === ticketRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [api, appliedSearch, feature, kind, level, notify],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setAppliedSearch(searchInput.trim());
  };

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <Card delay={40}>
        <CardTitle
          icon={<ScrollText size={16} />}
          aside={
            <ActionButton variant="ghost" size="sm" disabled={loading} icon={<RefreshCw size={13} />} onClick={() => void load(false)}>
              Rafraîchir
            </ActionButton>
          }
        >
          Journal complet
        </CardTitle>

        <form onSubmit={submitSearch} className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Select aria-label="Filtrer par niveau" value={level} onChange={(e) => setLevel(e.target.value as DashboardLogLevel | '')}>
            <option value="">Tous les niveaux</option>
            <option value="info">Info</option>
            <option value="success">Succès</option>
            <option value="warning">Avertissement</option>
            <option value="error">Erreur</option>
          </Select>

          <Select aria-label="Filtrer par feature" value={feature} onChange={(e) => setFeature(e.target.value)}>
            <option value="">Toutes les features</option>
            {features.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>

          <Select aria-label="Filtrer par type" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Tous les types</option>
            {kinds.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>

          <div className="flex gap-1.5">
            <Input aria-label="Rechercher dans les logs" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Rechercher…" />
            <ActionButton type="submit" variant="ghost" size="sm" aria-label="Lancer la recherche" icon={<Search size={14} />} />
          </div>
        </form>

        {loading ? (
          <div className="mt-4 flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <p className="py-8 text-center text-sm text-white/50">Aucun log pour ces filtres.</p>
        ) : (
          <>
            <div className="mt-4 divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-white/[0.02]">
              {logs.map((log) => {
                const when = new Date(log.createdAt).toLocaleString('fr-FR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <div key={log.id} className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-3">
                    <div className="flex shrink-0 items-center gap-2 text-[11px] font-mono text-white/45">
                      <span className={`h-2 w-2 rounded-full ${LEVEL_DOT[log.level]}`} aria-label={log.level} />
                      <span>{when}</span>
                    </div>
                    <div className={`min-w-0 flex-1 break-words text-xs ${LEVEL_COLORS[log.level]}`}>
                      {log.feature && <span className="mr-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white/65">{log.feature}</span>}
                      {log.title && <span className="mr-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/75">{log.title}</span>}
                      <span className="whitespace-pre-wrap">{log.message}</span>
                      {log.amount !== null && (
                        <span className={`ml-2 font-bold ${log.amount > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {log.amount > 0 ? '+' : ''}
                          {formatNumber(log.amount)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {hasMore && (
              <div className="mt-3">
                <ActionButton
                  variant="ghost"
                  className="w-full"
                  busy={loadingMore}
                  onClick={() => void load(true, logs[logs.length - 1]?.createdAt)}
                >
                  Charger plus
                </ActionButton>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
