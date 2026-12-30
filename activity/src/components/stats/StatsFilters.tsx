import type { StatsMember, StatsPeriod } from '../../../../src/features/activity/activity.types';
import { segmentClass } from '../segment-style';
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
    <div className="glass-solid sticky -top-3 z-20 flex flex-col gap-1 p-1 sm:flex-row sm:items-center">
      <MemberPicker members={members} selected={selected} myId={myId} onSelect={onMember} bare />
      <span aria-hidden className="mx-1 h-px bg-white/10 sm:mx-0 sm:h-6 sm:w-px" />
      <div role="group" aria-label="Période" className="grid shrink-0 grid-cols-3 gap-1">
        {PERIODS.map(option => (
          <button key={option.id} type="button" onClick={() => onPeriod(option.id)} aria-pressed={option.id === period} className={`whitespace-nowrap px-3 py-2 max-sm:py-2.5 md:px-5 ${segmentClass(option.id === period)}`}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
