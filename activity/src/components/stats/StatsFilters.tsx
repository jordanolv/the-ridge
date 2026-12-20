import type { StatsMember, StatsPeriod } from '../../../../src/features/activity/activity.types';
import { MemberPicker } from './MemberPicker';

const PERIODS: { id: StatsPeriod; label: string }[] = [
  { id: '7d', label: '7 jours' },
  { id: '30d', label: '30 jours' },
  { id: 'all', label: 'Tout' },
];

interface StatsFiltersProps {
  members: StatsMember[] | null;
  selected: { id: string; displayName: string };
  myId: string;
  period: StatsPeriod;
  onMember: (userId: string) => void;
  onPeriod: (period: StatsPeriod) => void;
}

/**
 * `sticky` se cale sous le padding haut de `<main>`, qui inclut déjà la marge de l'overlay
 * Discord : `-top-3` ramène la barre à 0,5 rem sous l'overlay, sur mobile comme sur desktop.
 */
export function StatsFilters({ members, selected, myId, period, onMember, onPeriod }: StatsFiltersProps) {
  return (
    <div className="sticky -top-3 z-20 flex flex-col gap-2 rounded-2xl border border-white/10 bg-night-900/95 p-2 shadow-[0_8px_32px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:flex-row sm:items-center">
      <MemberPicker members={members} selected={selected} myId={myId} onSelect={onMember} />
      <div role="group" aria-label="Période" className="grid shrink-0 grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
        {PERIODS.map(option => (
          <button
            key={option.id}
            type="button"
            onClick={() => onPeriod(option.id)}
            aria-pressed={option.id === period}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              option.id === period ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]' : 'text-white/55 hover:text-white'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
