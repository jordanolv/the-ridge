export interface SectionTab<T extends string> {
  id: T;
  emoji: string;
  label: string;
  /** Libellé sous 640 px, quand le libellé complet serait tronqué. */
  shortLabel?: string;
  badge?: number;
  badgeLabel?: string;
}

export const sectionTabClass = (selected: boolean) =>
  `flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold transition md:px-5 ${
    selected ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]' : 'text-white/55 hover:bg-white/5 hover:text-white'
  }`;

export function SectionTabs<T extends string>({ label, tabs, active, onSelect }: { label: string; tabs: readonly SectionTab<T>[]; active: T; onSelect: (id: T) => void }) {
  const crowded = tabs.length > 2;
  return (
    <div
      role="tablist"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      className="grid w-full gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1 md:inline-grid md:w-auto md:self-start"
    >
      {tabs.map(tab => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(tab.id)}
            className={sectionTabClass(selected)}
          >
            <span aria-hidden className={crowded ? 'max-sm:hidden' : undefined}>
              {tab.emoji}
            </span>
            {tab.shortLabel ? (
              <>
                <span className="truncate max-sm:hidden">{tab.label}</span>
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
              </>
            ) : (
              <span className="truncate">{tab.label}</span>
            )}
            {tab.badge ? (
              <>
                <span aria-hidden className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-500 px-1.5 text-[11px] font-black text-white">
                  {tab.badge}
                </span>
                {tab.badgeLabel && <span className="sr-only">{`, ${tab.badgeLabel}`}</span>}
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
