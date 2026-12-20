import { Database, Gauge, HardDrive, RefreshCw, Server, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BotHealth, DatabaseState, HealthStatus } from '../../../../../src/features/activity/admin.types';
import { formatLogTime, formatNumber, formatUptime } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';

const STATUS: Record<HealthStatus, { label: string; dot: string; tone: string }> = {
  ok: {
    label: 'Opérationnel',
    dot: 'bg-emerald-400',
    tone: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200',
  },
  degraded: {
    label: 'Dégradé',
    dot: 'bg-amber-400',
    tone: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  },
  down: {
    label: 'Hors service',
    dot: 'bg-rose-400',
    tone: 'border-rose-300/30 bg-rose-300/10 text-rose-200',
  },
};

const DATABASE: Record<DatabaseState, string> = {
  connected: 'Connectée',
  connecting: 'Connexion…',
  disconnecting: 'Déconnexion…',
  disconnected: 'Déconnectée',
  unknown: 'Inconnue',
};

function Metric({ icon, label, value, alert = false }: { icon: ReactNode; label: string; value: string; alert?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.04] p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50">
        {icon}
        {label}
      </p>
      <p className={`mt-1 truncate text-lg font-bold ${alert ? 'text-amber-200' : ''}`}>{value}</p>
    </div>
  );
}

export function HealthCard({ health, onRefresh }: { health: BotHealth; onRefresh: () => void }) {
  const status = STATUS[health.status];
  const { discord, database, process, logs24h } = health;
  return (
    <Card delay={60}>
      <CardTitle
        icon={<Server size={16} />}
        aside={
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-white/60 transition hover:bg-white/5 hover:text-white"
          >
            <RefreshCw size={13} />
            {formatLogTime(Date.parse(health.checkedAt))}
          </button>
        }
      >
        Santé du bot
      </CardTitle>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${status.tone}`}>
          <span className={`h-2 w-2 rounded-full ${status.dot}`} />
          {status.label}
        </span>
        <span className="text-sm text-white/55">
          {discord.ready ? `En ligne depuis ${formatUptime(Math.round((discord.uptimeMs ?? 0) / 1000))}` : 'Déconnecté de Discord'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        <Metric icon={<Gauge size={12} />} label="Ping Discord" value={discord.pingMs === null ? '—' : `${formatNumber(discord.pingMs)} ms`} />
        <Metric icon={<Database size={12} />} label="Base" value={DATABASE[database.state]} alert={database.state !== 'connected'} />
        <Metric icon={<HardDrive size={12} />} label="Mémoire" value={`${formatNumber(process.memoryMb)} Mo`} />
        <Metric icon={<TriangleAlert size={12} />} label="Erreurs 24 h" value={formatNumber(logs24h.errors)} alert={logs24h.errors > 0} />
        <Metric icon={<TriangleAlert size={12} />} label="Alertes 24 h" value={formatNumber(logs24h.warnings)} />
      </div>
    </Card>
  );
}
