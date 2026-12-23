import {
  PEAK_HUNTERS_VIEW_ID,
  peakHuntersSection,
  type PeakHuntersSection,
} from '../../../src/features/activity/views/peak-hunters.view';
import { SectionTabs, type SectionTab } from '../components/SectionTabs';
import type { Session } from '../lib/session';
import type { Navigate } from '../views/view';
import { Collection } from './Collection';
import { Expeditions } from './Expeditions';
import { Packs } from './Packs';

const SECTIONS: readonly SectionTab<PeakHuntersSection>[] = [
  { id: 'packs', emoji: '📦', label: 'Packs' },
  { id: 'expeditions', emoji: '🥾', label: 'Expéditions' },
  { id: 'collection', emoji: '🃏', label: 'Collection' },
];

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
      {retired ? <RetiredNotice onOpenCards={() => navigate('tcg')} /> : <SectionTabs label="Peak Hunters" tabs={SECTIONS} active={section} onSelect={open} />}
      <div key={`${section}:${params.user ?? ''}`} className="animate-fade-in">
        {section === 'packs' && <Packs session={session} />}
        {section === 'expeditions' && <Expeditions session={session} navigate={navigate} />}
        {section === 'collection' && <Collection session={session} userId={params.user} onShowMine={() => open('collection')} />}
      </div>
    </div>
  );
}
