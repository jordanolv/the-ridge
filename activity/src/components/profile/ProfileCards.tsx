import { ChevronRight, Headphones, MessageSquare, Trophy, Wallet, Zap } from 'lucide-react';
import type { ProfileSummary } from '../../../../src/features/activity/profile.types';
import { formatDuration, formatNumber, formatStat, percentChange, plural } from '../../lib/format';
import { useBranding } from '../../lib/branding';
import type { Navigate } from '../../views/view';
import { Card, CardTitle } from '../ui';

const parisShortDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
const ymdDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

const ordinal = (rank: number) => (rank === 1 ? '1er' : `${rank}e`);

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-white/55">{label}</span>
      <span className={`tabular-nums ${strong ? 'text-lg font-black' : 'font-semibold text-white/85'}`}>{value}</span>
    </div>
  );
}

export function SalaryCard({ salary, delay }: { salary: ProfileSummary['salary']; delay: number }) {
  const { currencySymbol } = useBranding();
  const { last, estimate, threshold } = salary;
  return (
    <Card delay={delay} className="flex flex-col">
      <CardTitle icon={<Wallet size={16} />} aside={last && <span className="shrink-0 text-xs text-white/45">versé {parisShortDay.format(last.paidAt)}</span>}>
        Salaire
      </CardTitle>
      {last ? (
        <div className="flex flex-col gap-2">
          <Line label="Base fixe" value={`${formatNumber(last.base)} ${currencySymbol}`} />
          <Line label="Part d'activité" value={`${formatNumber(last.variable)} ${currencySymbol}`} />
          <div className="my-1 h-px bg-white/10" />
          <Line label="Total versé" value={`${formatNumber(last.total)} ${currencySymbol}`} strong />
          <p className="text-xs text-white/45">
            {formatNumber(last.points)} points · {ordinal(last.rank)} sur {plural(last.headcount, 'qualifié')}
          </p>
        </div>
      ) : (
        <p className="text-sm text-white/60">
          Pas encore de salaire.
          {threshold !== null && ` La paie tombe chaque lundi dès ${formatNumber(threshold)} points d'activité dans la semaine.`}
        </p>
      )}
      <div className="mt-auto pt-4">
        <p className="rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-white/60">
          {estimate ? (
            <>
              Si la semaine s'arrêtait maintenant : <span className="font-semibold text-amber-200">≈ {formatNumber(estimate.amount)} {currencySymbol}</span> ({ordinal(estimate.rank)} sur {estimate.qualified})
            </>
          ) : threshold !== null ? (
            `Pas encore qualifié cette semaine : il faut ${formatNumber(threshold)} points.`
          ) : (
            'La paie hebdomadaire est en pause.'
          )}
        </p>
      </div>
    </Card>
  );
}

export function WeekCard({ week, delay }: { week: NonNullable<ProfileSummary['week']>; delay: number }) {
  const trend = percentChange(week.points, week.lastWeekPoints);
  return (
    <Card delay={delay} className="flex flex-col">
      <CardTitle icon={<Zap size={16} />} aside={<span className="shrink-0 text-xs text-white/45">depuis {parisShortDay.format(ymdDate(week.startedOn))}</span>}>
        Ta semaine
      </CardTitle>
      <p className="text-3xl font-black tracking-tight">{formatNumber(week.points)} pts</p>
      <p className={`text-sm ${trend === null ? 'text-white/50' : trend >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
        {trend === null ? 'Première semaine comptée' : `${trend >= 0 ? '+' : ''}${trend} % vs semaine dernière (${formatNumber(week.lastWeekPoints)} pts)`}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-white/[0.04] p-3">
          <p className="flex items-center gap-1.5 text-xs text-white/55">
            <MessageSquare size={13} /> Messages
          </p>
          <p className="text-xl font-bold tabular-nums">{formatNumber(week.messages)}</p>
        </div>
        <div className="rounded-xl bg-white/[0.04] p-3">
          <p className="flex items-center gap-1.5 text-xs text-white/55">
            <Headphones size={13} /> Vocal
          </p>
          <p className="text-xl font-bold tabular-nums">{formatDuration(week.voiceSeconds)}</p>
        </div>
      </div>
      <p className="mt-auto pt-3 text-xs text-white/45">Voc et messages font tes points, remis à zéro chaque lundi : ce sont eux qui comptent pour la paie.</p>
    </Card>
  );
}

export function RanksCard({ ranks, delay, onNavigate, title = 'Tes rangs' }: { ranks: ProfileSummary['ranks']; delay: number; onNavigate: Navigate; title?: string }) {
  return (
    <Card delay={delay} className="flex flex-col">
      <CardTitle icon={<Trophy size={16} />} aside={<span className="text-xs text-white/45">sur {plural(ranks.players, 'membre')}</span>}>
        {title}
      </CardTitle>
      <ul className="flex flex-col gap-1.5">
        {ranks.entries.map(entry => (
          <li key={entry.id}>
            <button
              onClick={() => onNavigate('leaderboards', { board: entry.id })}
              className="flex w-full items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 text-left text-sm transition hover:bg-white/[0.07]"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{entry.label}</span>
                <span className="block truncate text-xs tabular-nums text-white/50">{formatStat(entry.value, entry.unit)}</span>
              </span>
              <span className="w-16 text-right font-bold tabular-nums">{entry.rank === null ? '—' : ordinal(entry.rank)}</span>
              <ChevronRight size={16} className="text-white/35" />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function birthdayKpi(birthday: ProfileSummary['birthday']): { label: string; value: string; detail: string } {
  if (!birthday) return { label: 'Anniversaire', value: '—', detail: 'Ajoute-le avec /profile sur le serveur' };
  return {
    label: 'Anniversaire',
    value: `${birthday.day === 1 ? '1er' : birthday.day} ${MONTHS[birthday.month - 1]}`,
    detail: birthday.daysUntil === 0 ? "C'est aujourd'hui, bon anniversaire !" : `Dans ${plural(birthday.daysUntil, 'jour')}`,
  };
}
