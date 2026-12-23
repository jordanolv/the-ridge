import {
  PEAK_HUNTERS_SECTIONS,
  PEAK_HUNTERS_VIEW_ID,
  peakHuntersSection,
  type PeakHuntersSection,
} from '../../../src/features/activity/views/peak-hunters.view';
import type { Session } from '../lib/session';
import type { Navigate } from '../views/view';
import { Collection } from './Collection';
import { Expeditions } from './Expeditions';
import { Packs } from './Packs';

const SECTION_LABELS: Record<PeakHuntersSection, { emoji: string; label: string }> = {
  packs: { emoji: '📦', label: 'Packs' },
  expeditions: { emoji: '🥾', label: 'Expéditions' },
  collection: { emoji: '🃏', label: 'Collection' },
};

function SectionTabs({ active, onSelect }: { active: PeakHuntersSection; onSelect: (section: PeakHuntersSection) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Peak Hunters"
      className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1 md:inline-grid md:w-auto md:self-start"
    >
      {PEAK_HUNTERS_SECTIONS.map(section => {
        const selected = section === active;
        const { emoji, label } = SECTION_LABELS[section];
        return (
          <button
            key={section}
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(section)}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold transition md:px-5 ${
              selected ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]' : 'text-white/55 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span aria-hidden>{emoji}</span>
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PeakHunters({ session, params, navigate }: { session: Session; params: Record<string, string>; navigate: Navigate }) {
  const section = peakHuntersSection(params.section);
  const open = (next: PeakHuntersSection) => navigate(PEAK_HUNTERS_VIEW_ID, { section: next });

  return (
    <div className="flex flex-col gap-5">
      <SectionTabs active={section} onSelect={open} />
      <div key={`${section}:${params.user ?? ''}`} className="animate-fade-in">
        {section === 'packs' && <Packs session={session} />}
        {section === 'expeditions' && <Expeditions session={session} navigate={navigate} />}
        {section === 'collection' && <Collection session={session} userId={params.user} onShowMine={() => open('collection')} />}
      </div>
    </div>
  );
}
