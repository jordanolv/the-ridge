import { Recycle } from 'lucide-react';
import { useEffect } from 'react';
import type { TcgRecyclePreview } from '../../../../src/features/tcg/tcg-selection';
import { TCG_RARITY_SYMBOLS, type TcgRarity } from '../../../../src/features/tcg/tcg.types';
import { formatNumber, plural } from '../../lib/format';

export interface RecycleLine {
  id: string;
  title: string;
  rarity: TcgRarity;
  spare: number;
}

export function RecycleConfirm({
  preview,
  lines,
  perBooster,
  busy,
  onConfirm,
  onCancel,
}: {
  preview: TcgRecyclePreview;
  lines: RecycleLine[];
  perBooster: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, onCancel]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-night-950/80 p-4 backdrop-blur-sm" onClick={event => event.target === event.currentTarget && !busy && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-label="Confirmer le recyclage" className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-white/10 bg-night-900 p-5 shadow-2xl">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
          <Recycle size={18} /> Recycler {plural(preview.cards, 'double')} ?
        </h2>
        <p className="text-sm text-white/60">Tu gardes un exemplaire de chaque carte, et les cartes proposées dans un échange restent de côté.</p>
        <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-sm">
          {lines.map(line => (
            <li key={line.id} className="flex justify-between gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5">
              <span className="min-w-0 truncate">
                {TCG_RARITY_SYMBOLS[line.rarity]} {line.title}
              </span>
              <span className="shrink-0 text-white/55">×{line.spare}</span>
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100">
          +{formatNumber(preview.fragments)} 🧩 fragments · {formatNumber(perBooster)} fragments = 1 booster au choix
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onCancel} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/85 transition enabled:hover:bg-white/5 disabled:opacity-40">
            Annuler
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="rounded-xl bg-white px-5 py-2 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:opacity-60">
            {busy ? 'Recyclage…' : 'Confirmer le recyclage'}
          </button>
        </div>
      </div>
    </div>
  );
}
