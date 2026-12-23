import type { RarityProgress } from '../../../../src/features/activity/activity.types';

export function RarityProgressList({ rarities }: { rarities: readonly RarityProgress[] }) {
  return (
    <div className="flex flex-col gap-2.5">
      {rarities.map(rarity => (
        <div key={rarity.id} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 truncate text-white/70">{rarity.label}</span>
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: `${(rarity.owned / Math.max(1, rarity.total)) * 100}%`, backgroundColor: rarity.color }} />
          </div>
          <span className="w-14 shrink-0 text-right font-semibold tabular-nums">
            {rarity.owned}/{rarity.total}
          </span>
        </div>
      ))}
    </div>
  );
}
