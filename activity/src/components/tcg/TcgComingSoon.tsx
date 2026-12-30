import { Camera, GalleryHorizontalEnd, Sparkles } from 'lucide-react';
import { Card } from '../ui';

export function TcgComingSoon({ onUploadPhotos }: { onUploadPhotos: () => void }) {
  return (
    <Card className="py-8 md:px-8">
      <div data-testid="tcg-coming-soon" className="flex flex-col items-start gap-4 md:flex-row md:items-center md:gap-8">
      <div aria-hidden className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl border border-glow-cyan/40 bg-glow-cyan/10 text-glow-cyan">
        <GalleryHorizontalEnd size={40} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-glow-cyan">
          <Sparkles size={14} /> Bientôt disponible
        </p>
        <h2 className="text-2xl font-black tracking-tight md:text-3xl">Ridge TCG · Bientôt disponible</h2>
        <p className="max-w-2xl text-sm text-white/70">
          Des cartes à collectionner à l’image des membres, revisitées en illustration dans l’univers alpin du serveur. Dépose dès maintenant tes portraits pour
          faire partie de la première série : ils restent privés jusqu’à leur validation.
        </p>
      </div>
      <button
        type="button"
        onClick={onUploadPhotos}
        className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-glow-cyan px-4 py-2.5 text-sm font-bold text-night-950 transition hover:brightness-110"
      >
        <Camera size={16} /> Déposer mes portraits
      </button>
      </div>
    </Card>
  );
}
