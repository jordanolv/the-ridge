import { X } from 'lucide-react';
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { isHoloRarity, TCG_RARITY_LABELS, TCG_RARITY_SYMBOLS, type TcgDisplayCard as TcgDisplayCardView } from '../../../../src/features/tcg/tcg.types';
import { formatNumber } from '../../lib/format';
import { useModalLayer } from '../../lib/use-modal-layer';
import { TcgDisplayCard } from './TcgDisplayCard';

const MAX_TILT = 16;

interface Tilt {
  x: number;
  y: number;
  active: boolean;
}

const REST: Tilt = { x: 0.5, y: 0.5, active: false };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-white/5 py-1.5">
      <dt className="text-xs uppercase tracking-wide text-white/45">{label}</dt>
      <dd className="text-right text-sm font-semibold text-white/90">{children}</dd>
    </div>
  );
}

export function CardInspector({ entry, count, onClose }: { entry: TcgDisplayCardView; count: number | null; onClose: () => void }) {
  const [tilt, setTilt] = useState<Tilt>(REST);
  const { card, set } = entry;
  const dialog = useRef<HTMLDivElement>(null);
  useModalLayer(dialog, onClose);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    setTilt({ x, y, active: true });
  };

  const effects = [isHoloRarity(card.rarity) && 'Reflets holo', card.fullArt && 'Full art'].filter(Boolean) as string[];
  const stage = {
    transform: `perspective(1100px) rotateX(${((0.5 - tilt.y) * MAX_TILT * 2).toFixed(2)}deg) rotateY(${((tilt.x - 0.5) * MAX_TILT * 2).toFixed(2)}deg)`,
    transition: tilt.active ? 'transform 60ms linear' : 'transform 500ms cubic-bezier(.2,.8,.2,1)',
    '--glare-x': `${(tilt.x * 100).toFixed(1)}%`,
    '--glare-y': `${(tilt.y * 100).toFixed(1)}%`,
  } as CSSProperties;

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label={`Inspecter ${card.title}`}
      className="fixed inset-0 z-50 flex flex-col items-center gap-6 overflow-y-auto overscroll-contain bg-night-950/92 outline-none px-4 pb-10 pt-14 backdrop-blur-md md:flex-row md:justify-center md:gap-12 md:px-10 md:pt-10"
      onClick={event => event.target === event.currentTarget && onClose()}
    >
      <button type="button" onClick={onClose} aria-label="Fermer" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white">
        <X size={18} />
      </button>
      <div
        data-testid="tcg-inspector-surface"
        className="shrink-0 touch-none select-none"
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={() => setTilt(REST)}
        onPointerUp={event => event.pointerType !== 'mouse' && setTilt(REST)}
        onPointerCancel={() => setTilt(REST)}
      >
        <div data-testid="tcg-inspector-stage" className="relative" style={stage}>
          <TcgDisplayCard entry={entry} size="lg" />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[18px] mix-blend-overlay transition-opacity"
            style={{ opacity: tilt.active ? 0.55 : 0, background: 'radial-gradient(circle at var(--glare-x) var(--glare-y), rgba(255,255,255,.75), transparent 55%)' }}
          />
        </div>
      </div>
      <section className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/45">
          {set.code} · {String(card.number).padStart(3, '0')}/{String(set.printedTotal).padStart(3, '0')}
        </p>
        <h2 className="text-2xl font-black tracking-tight">{card.title}</h2>
        {card.subtitle && <p className="text-sm text-white/60">{card.subtitle}</p>}
        <dl className="mt-4 flex flex-col">
          <Fact label="Rareté">
            {TCG_RARITY_SYMBOLS[card.rarity]} {TCG_RARITY_LABELS[card.rarity]}
          </Fact>
          <Fact label="Série">
            {set.icon} {set.name}
          </Fact>
          <Fact label="Catégorie">{card.categoryLabel}</Fact>
          {count !== null && <Fact label="Possédée">×{formatNumber(count)}</Fact>}
          {effects.length > 0 && <Fact label="Effets">{effects.join(' · ')}</Fact>}
          {card.artistCredit && <Fact label="Illustration">{card.artistCredit}</Fact>}
        </dl>
        {(card.flavorText || card.quote) && (
          <div className="mt-4 flex flex-col gap-2 text-sm text-white/75">
            {card.flavorText && <p className="italic">{card.flavorText}</p>}
            {card.quote && <p className="text-white/55">« {card.quote} »</p>}
          </div>
        )}
        <p className="mt-4 text-xs text-white/40">Bouge la souris ou fais glisser ton doigt sur la carte pour l’incliner.</p>
      </section>
    </div>
  );
}
