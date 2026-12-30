import { ImageOff, ImagePlus, LoaderCircle, RefreshCw, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MemberPhotoSlotView } from '../../../../src/features/member-photos/member-photos.types';
import type { PhotoDisplay } from '../../lib/photo-review-readiness';
import { usePrivateImage } from '../../lib/private-image';
import type { Session } from '../../lib/session';

export const ACCEPTED_PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

interface PrivatePhotoProps {
  session: Session;
  url: string | null;
  alt: string;
  onDisplay?: (url: string, display: PhotoDisplay) => void;
}

export function PrivatePhoto({ session, url, alt, onDisplay }: PrivatePhotoProps) {
  const image = usePrivateImage(session, url);
  const [decoded, setDecoded] = useState<{ src: string; ok: boolean } | null>(null);
  const src = image.status === 'ready' ? image.src : null;
  const display: PhotoDisplay =
    image.status !== 'ready' ? image.status : decoded?.src !== src ? 'loading' : decoded.ok ? 'shown' : 'error';

  useEffect(() => {
    if (url) onDisplay?.(url, display);
  }, [url, display, onDisplay]);

  if (!url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-white/[0.03] text-white/25">
        <UserRound size={56} strokeWidth={1.25} />
      </div>
    );
  }
  if (display === 'error') {
    return (
      <div data-testid="photo-unavailable" className="flex h-full w-full flex-col items-center justify-center gap-2 bg-white/[0.03] text-center text-xs text-white/45">
        <ImageOff size={32} strokeWidth={1.5} />
        Photo indisponible
      </div>
    );
  }
  return (
    <div className="relative h-full w-full">
      {display !== 'shown' && <div className="absolute inset-0 animate-pulse bg-white/[0.06]" />}
      {src && (
        <img
          key={src}
          src={src}
          alt={alt}
          className={`h-full w-full object-cover ${display === 'shown' ? 'animate-fade-in' : 'invisible'}`}
          draggable={false}
          onLoad={() => setDecoded({ src, ok: true })}
          onError={() => setDecoded({ src, ok: false })}
        />
      )}
    </div>
  );
}

interface PhotoSlotProps {
  session: Session;
  slot: MemberPhotoSlotView;
  url: string | null;
  busy: boolean;
  disabled: boolean;
  onPick: (file: File) => void;
}

function EmptySlot() {
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-2 text-thieves-muted transition group-hover:text-thieves-cream">
      <ImagePlus size={26} strokeWidth={1.6} className="text-thieves-sky" />
      <span className="text-xs font-bold sm:text-sm">Ajouter</span>
    </span>
  );
}

export function PhotoSlot({ session, slot, url, busy, disabled, onPick }: PhotoSlotProps) {
  const input = useRef<HTMLInputElement>(null);
  const number = slot.slot + 1;
  const filled = Boolean(slot.photo);
  const action = filled ? 'Remplacer' : 'Ajouter';

  return (
    <figure data-testid={`photo-slot-${slot.slot}`} data-filled={filled} className="min-w-0">
      <button
        type="button"
        disabled={disabled || busy}
        aria-busy={busy}
        onClick={() => input.current?.click()}
        aria-label={`${action} la photo ${number}`}
        className={`group relative block aspect-[4/5] w-full overflow-hidden border text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-thieves-sky disabled:cursor-not-allowed ${
          filled ? 'border-thieves-line hover:border-thieves-sky' : 'border-dashed border-thieves-line bg-thieves-rail/60 hover:border-thieves-sky disabled:opacity-50'
        }`}
      >
        {filled ? <PrivatePhoto session={session} url={url} alt={`Photo ${number}`} /> : <EmptySlot />}
        <span aria-hidden className="absolute left-0 top-0 bg-thieves-rail/85 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-thieves-muted">
          {number}
        </span>
        {filled && (
          <span aria-hidden className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-thieves-rail/85 py-1.5 text-xs font-bold text-thieves-cream transition group-hover:bg-thieves-sky group-hover:text-thieves-rail">
            <RefreshCw size={12} /> Remplacer
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-thieves-rail/75">
            <LoaderCircle className="animate-spin text-thieves-sky" size={28} />
            <span className="sr-only">Envoi en cours</span>
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_PHOTO_TYPES}
        className="hidden"
        tabIndex={-1}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onPick(file);
        }}
      />
    </figure>
  );
}
