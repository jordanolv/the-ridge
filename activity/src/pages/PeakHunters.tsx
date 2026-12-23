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

function RetiredNotice({ onOpenCards }: { onOpenCards: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-white/75">
        Peak Hunters est terminé : packs et expéditions ont été convertis. Tes montagnes restent dans ta collection, les cartes se jouent maintenant dans 🃏 Cartes.
      </p>
      <button onClick={onOpenCards} className="shrink-0 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-night-950 transition hover:brightness-110">
        Ouvrir les Cartes
      </button>
    </div>
  );
}

export function PeakHunters({ session, params, navigate, retired }: { session: Session; params: Record<string, string>; navigate: Navigate; retired: boolean }) {
  const section = retired ? 'collection' : peakHuntersSection(params.section);
  const open = (next: PeakHuntersSection) => navigate(PEAK_HUNTERS_VIEW_ID, { section: next });

  return (
    <div className="flex flex-col gap-5">
      {retired ? <RetiredNotice onOpenCards={() => navigate('tcg')} /> : <SectionTabs active={section} onSelect={open} />}
      <div key={`${section}:${params.user ?? ''}`} className="animate-fade-in">
        {section === 'packs' && <Packs session={session} />}
        {section === 'expeditions' && <Expeditions session={session} navigate={navigate} />}
        {section === 'collection' && <Collection session={session} userId={params.user} onShowMine={() => open('collection')} />}
      </div>
    </div>
  );
}
