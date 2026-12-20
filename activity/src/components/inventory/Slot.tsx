import type { CSSProperties, ReactNode } from 'react';

export interface SlotMeter {
  value: number;
  color: string;
}

interface SlotProps {
  label: string;
  tint?: string;
  art?: ReactNode;
  caption?: string;
  count?: string;
  badge?: string;
  meter?: SlotMeter;
  selected?: boolean;
  onSelect?: () => void;
}

export function tintedBackground(tint: string): CSSProperties {
  return {
    background: `radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, ${tint} 34%, transparent), transparent 70%), linear-gradient(170deg, color-mix(in srgb, ${tint} 30%, #0c0f24), color-mix(in srgb, ${tint} 10%, #070814))`,
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint} 40%, transparent)`,
  };
}

export function EmptySlot() {
  return (
    <div
      aria-hidden
      className="grid aspect-square place-items-center rounded-lg border border-white/[0.06] bg-[linear-gradient(160deg,rgba(255,255,255,0.035),rgba(255,255,255,0.01))]"
    >
      <span className="h-[22%] w-[22%] rounded-[3px] border border-white/[0.07]" />
    </div>
  );
}

export function Slot({ label, tint, art, caption, count, badge, meter, selected = false, onSelect }: SlotProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      className={`@container group relative grid aspect-square min-w-0 place-items-center overflow-hidden rounded-lg transition duration-150 hover:brightness-125 focus-visible:outline-none ${
        selected
          ? 'ring-2 ring-glow-cyan shadow-[0_0_22px_rgba(103,232,249,0.35)]'
          : 'focus-visible:ring-2 focus-visible:ring-white/50'
      } ${tint ? '' : 'border border-dashed border-white/[0.12] bg-white/[0.02]'}`}
      style={tint ? tintedBackground(tint) : undefined}
    >
      <span className="grid h-full w-full place-items-center px-[16%] pb-[24%] pt-[12%] transition group-hover:scale-105">
        {art}
      </span>

      {badge && (
        <span className="absolute right-1 top-1 rounded-[4px] bg-emerald-400/90 px-1 py-px text-[8px] font-black uppercase leading-none tracking-wide text-night-950 @[120px]:text-[10px]">
          {badge}
        </span>
      )}

      {caption && (
        <span
          className={`absolute left-1 max-w-[calc(100%-0.5rem)] truncate rounded-[4px] bg-black/45 px-1 py-px text-[8px] font-bold uppercase leading-tight text-white/80 @[120px]:text-[10px] ${
            meter ? 'bottom-2.5' : 'bottom-1'
          }`}
        >
          {caption}
        </span>
      )}

      {count && (
        <span
          className={`absolute right-1 text-[11px] font-black leading-none tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] @[120px]:text-sm ${
            meter ? 'bottom-2.5' : 'bottom-1'
          }`}
        >
          {count}
        </span>
      )}

      {meter && (
        <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-black/50">
          <span
            className="block h-full rounded-full"
            style={{ width: `${Math.round(meter.value * 100)}%`, backgroundColor: meter.color, boxShadow: `0 0 6px ${meter.color}` }}
          />
        </span>
      )}
    </button>
  );
}
