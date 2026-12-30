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

function RetiredNotice({ onOpenBoosters }: { onOpenBoosters?: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-white/75">
        Les montagnes se découvrent maintenant en Expédition, depuis le bouton 🏔️ Expédition du Refuge : chaque retour en ajoute une à ta collection. Tes anciens packs et tickets sont conservés.
      </p>
      {onOpenBoosters && (
        <button onClick={onOpenBoosters} className="shrink-0 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-night-950 transition hover:brightness-110">
          Ouvrir les boosters
        </button>
      )}
    </div>
  );
}

export function PeakHunters({
  session,
  params,
  navigate,
  retired,
  onOpenBoosters,
}: {
  session: Session;
  params: Record<string, string | undefined>;
  navigate: Navigate;
  retired: boolean;
  onOpenBoosters?: () => void;
}) {
  const section = retired ? 'collection' : peakHuntersSection(params.section);
  const open = (next: PeakHuntersSection) => navigate(PEAK_HUNTERS_VIEW_ID, { section: next });

  return (
    <div className="flex flex-col gap-5">
      {retired ? <RetiredNotice onOpenBoosters={onOpenBoosters} /> : <SectionTabs label="Expédition" tabs={SECTIONS} active={section} onSelect={open} />}
      <div key={`${section}:${params.user ?? ''}`} className="animate-fade-in">
        {section === 'packs' && <Packs session={session} />}
        {section === 'expeditions' && <Expeditions session={session} navigate={navigate} />}
        {section === 'collection' && <Collection session={session} userId={params.user} onShowMine={() => open('collection')} />}
      </div>
    </div>
  );
}
