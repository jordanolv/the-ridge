import { ImagePlus } from 'lucide-react';
import { MY_PROFILE_VIEW_ID } from '../../../../src/features/activity/views/me.view';
import { useMyPhotos } from '../../lib/my-photos';

export function PhotosReminderPill({ active, onSelect }: { active: string; onSelect: (view: string, params?: Record<string, string>) => void }) {
  const { reminder } = useMyPhotos();
  if (!reminder || active === MY_PROFILE_VIEW_ID) return null;

  return (
    <button
      type="button"
      data-testid="photos-reminder"
      onClick={() => onSelect(MY_PROFILE_VIEW_ID, { section: 'photos' })}
      aria-label="Ajouter mes photos pour les cartes du Ridge TCG"
      title="Ajouter mes photos"
      className="animate-pop-in relative inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap border border-thieves-line px-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-thieves-cream/85 transition after:absolute after:-inset-2 after:content-[''] hover:border-thieves-sky hover:text-thieves-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-thieves-sky sm:px-2.5"
    >
      <ImagePlus size={13} className="text-thieves-sky" aria-hidden />
      <span className="sm:hidden">Photos</span>
      <span className="max-sm:hidden">Ajouter mes photos</span>
    </button>
  );
}
