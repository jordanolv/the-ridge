import type { HoldKey } from '../../../../src/features/ascension/game/keys';
import type { KeyLabels } from './keyboard-layout';

const SIZES = {
  sm: 'h-7 min-w-7 text-sm',
  md: 'h-9 min-w-9 text-base',
  lg: 'h-16 min-w-16 text-2xl',
};

export function SpaceBar({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 10" className={className} aria-hidden>
      <path d="M3 2v5h18V2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function KeyCap({ hold, labels, size = 'md', pressed = false }: { hold: HoldKey; labels: KeyLabels; size?: keyof typeof SIZES; pressed?: boolean }) {
  const jete = hold === 'Space';
  const tone = jete ? 'border-amber-300/80 text-amber-200' : 'border-glow-cyan/70 text-white';
  return (
    <span
      className={`inline-grid place-items-center rounded-lg border-2 border-b-4 bg-night-950/75 px-1.5 font-black leading-none shadow-[0_2px_10px_rgba(0,0,0,0.45)] transition ${SIZES[size]} ${tone} ${jete ? 'px-3' : ''} ${pressed ? 'translate-y-0.5 border-b-2 bg-white/15' : ''}`}
    >
      {jete ? <SpaceBar className={size === 'lg' ? 'w-9' : 'w-5'} /> : labels[hold]}
    </span>
  );
}
