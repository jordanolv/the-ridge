import { ImagePlus, LoaderCircle, RefreshCw, UserRound } from 'lucide-react';
import { useRef } from 'react';
import type { MemberPhotoSlotView } from '../../../../src/features/member-photos/member-photos.types';
import { usePrivateImage } from '../../lib/private-image';
import type { Session } from '../../lib/session';

export const ACCEPTED_PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

export function PrivatePhoto({ session, url, alt }: { session: Session; url: string | null; alt: string }) {
  const source = usePrivateImage(session, url);
  if (!url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-white/[0.03] text-white/25">
        <UserRound size={56} strokeWidth={1.25} />
      </div>
    );
  }
  return source ? <img src={source} alt={alt} className="h-full w-full object-cover" draggable={false} /> : <div className="h-full w-full animate-pulse bg-white/[0.06]" />;
}

interface PhotoSlotProps {
  session: Session;
  slot: MemberPhotoSlotView;
  url: string | null;
  busy: boolean;
  disabled: boolean;
  onPick: (file: File) => void;
}

export function PhotoSlot({ session, slot, url, busy, disabled, onPick }: PhotoSlotProps) {
  const input = useRef<HTMLInputElement>(null);
  const label = `Photo ${slot.slot + 1}`;
  const filled = Boolean(slot.photo);

  return (
    <figure data-testid={`photo-slot-${slot.slot}`} className="glass flex flex-col overflow-hidden">
      <div className="relative aspect-[4/5] w-full">
        <PrivatePhoto session={session} url={url} alt={label} />
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-night-950/70">
            <LoaderCircle className="animate-spin" size={32} />
          </div>
        )}
      </div>
      <figcaption className="flex items-center justify-between gap-2 p-3">
        <span className="text-sm font-semibold text-white/70">{label}</span>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-sm font-semibold transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {filled ? <RefreshCw size={14} /> : <ImagePlus size={14} />}
          {filled ? 'Remplacer' : 'Ajouter'}
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_PHOTO_TYPES}
          className="hidden"
          aria-label={`${filled ? 'Remplacer' : 'Ajouter'} la ${label.toLowerCase()}`}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) onPick(file);
          }}
        />
      </figcaption>
    </figure>
  );
}
