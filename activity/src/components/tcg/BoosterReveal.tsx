import { Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TCG_RARITY_COLORS, TCG_RARITY_LABELS, TCG_RARITY_SYMBOLS, tcgRarityRank, type TcgOpeningView, type TcgRevealedCard } from '../../../../src/features/tcg/tcg.types';
import { tcgImageUrl } from '../../lib/tcg-display';
import { TcgCard } from './TcgCard';

function RevealedCard({ entry }: { entry: TcgRevealedCard }) {
  const { card, set, overlay, css } = entry;
  return (
    <TcgCard
      card={{ ...card, imageUrl: card.imageAssetId ? tcgImageUrl(card.imageAssetId) : card.imageUrl }}
      set={{ code: set.code, name: set.name, icon: set.icon, total: set.printedTotal }}
      overlay={overlay ? { url: tcgImageUrl(overlay.assetId), hideText: overlay.hideText } : null}
      customCss={css}
      size="sm"
    />
  );
}

function CardSlot({ entry, flipped, onFlip, accent }: { entry: TcgRevealedCard; flipped: boolean; onFlip: () => void; accent: string }) {
  const rare = tcgRarityRank(entry.card.rarity) >= tcgRarityRank('holo');
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onFlip}
        disabled={flipped}
        aria-label={flipped ? entry.card.title : 'Retourner la carte'}
        className="relative [perspective:1200px]"
        style={{ width: 168, aspectRatio: '5 / 7' }}
      >
        <div className={`absolute inset-0 transition-transform duration-700 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : 'hover:-translate-y-1'}`}>
          <div
            className="absolute inset-0 grid place-items-center rounded-[7px] border border-white/15 [backface-visibility:hidden]"
            style={{ background: `radial-gradient(circle at 50% 35%, ${accent}55, #0b0816 70%)` }}
          >
            <span className="text-4xl opacity-80">🃏</span>
          </div>
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <RevealedCard entry={entry} />
          </div>
        </div>
        {flipped && rare && <div className="pointer-events-none absolute -inset-3 animate-pulse rounded-2xl" style={{ boxShadow: `0 0 32px ${TCG_RARITY_COLORS[entry.card.rarity]}` }} />}
      </button>
      <p className={`flex h-5 items-center gap-1 text-xs font-semibold transition ${flipped ? 'opacity-100' : 'opacity-0'}`} style={{ color: TCG_RARITY_COLORS[entry.card.rarity] }}>
        {TCG_RARITY_SYMBOLS[entry.card.rarity]} {TCG_RARITY_LABELS[entry.card.rarity]}
        {entry.isNew && <span className="rounded-full bg-emerald-400/20 px-1.5 text-emerald-300">Nouvelle</span>}
      </p>
    </div>
  );
}

export function BoosterReveal({ opening, onRevealed, onClose }: { opening: TcgOpeningView; onRevealed: () => void; onClose: () => void }) {
  const [flipped, setFlipped] = useState<boolean[]>(() => opening.cards.map(() => opening.replayed));
  const reported = useRef(false);
  const done = flipped.every(Boolean);
  const fresh = opening.cards.filter(card => card.isNew).length;

  useEffect(() => {
    if (!done || reported.current) return;
    reported.current = true;
    onRevealed();
  }, [done, onRevealed]);

  const flip = (index: number) => setFlipped(current => current.map((value, position) => value || position === index));
  const flipNext = () => {
    const next = flipped.indexOf(false);
    if (next >= 0) flip(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ouverture : ${opening.booster.name}`}
      className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-night-950/90 px-4 py-8 backdrop-blur-md"
      style={{ '--tint': opening.booster.accentColor } as CSSProperties}
    >
      <div className="flex w-full max-w-5xl items-center justify-between">
        <div>
          <p className="text-sm text-white/55">{done ? `${fresh} nouvelle${fresh > 1 ? 's' : ''} sur ${opening.cards.length}` : 'Touchez une carte pour la retourner'}</p>
          <h2 className="text-2xl font-black tracking-tight">
            {opening.booster.icon || '🃏'} {opening.booster.name}
          </h2>
        </div>
        {done && (
          <button onClick={onClose} aria-label="Fermer" className="rounded-full border border-white/15 p-2 text-white/70 transition hover:bg-white/10">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="my-auto flex flex-wrap justify-center gap-4 py-8">
        {opening.cards.map((entry, index) => (
          <CardSlot key={`${entry.card.id}-${index}`} entry={entry} flipped={flipped[index]} onFlip={() => flip(index)} accent={opening.booster.accentColor} />
        ))}
      </div>

      <div className="flex gap-3">
        {done ? (
          <button onClick={onClose} className="rounded-xl bg-white px-6 py-2.5 font-semibold text-night-950 transition hover:brightness-110">
            Continuer
          </button>
        ) : (
          <>
            <button onClick={flipNext} className="rounded-xl border border-white/15 px-5 py-2.5 font-semibold text-white/85 transition hover:bg-white/5">
              Carte suivante
            </button>
            <button
              onClick={() => setFlipped(opening.cards.map(() => true))}
              className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-semibold text-night-950 transition hover:brightness-110"
            >
              <Sparkles size={16} /> Tout révéler
            </button>
          </>
        )}
      </div>
    </div>
  );
}
