import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

type Pending = 'reveal-all' | 'disable' | null;

export interface SpoilerBarProps {
  antiSpoiler: boolean;
  revealed: number;
  unseen: number;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onRevealAll: () => void;
  onConceal: () => void;
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

const actionClass = 'rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/75 transition hover:bg-white/10 hover:text-white disabled:opacity-40';

export function SpoilerBar({ antiSpoiler, revealed, unseen, busy, onToggle, onRevealAll, onConceal }: SpoilerBarProps) {
  const [pending, setPending] = useState<Pending>(null);
  const confirm = () => {
    if (pending === 'reveal-all') onRevealAll();
    if (pending === 'disable') onToggle(false);
    setPending(null);
  };

  const detail = antiSpoiler
    ? revealed > 0
      ? `${plural(revealed, 'résultat révélé')} par toi${unseen > 0 ? `, ${plural(unseen, 'match')} encore ${unseen > 1 ? 'masqués' : 'masqué'}` : ''}. Classements et qualifiés ne comptent que ce que tu as révélé.`
      : 'Aucun résultat affiché depuis le début de l’édition, même ceux déjà vus : scores, vainqueurs, classements, qualifiés.'
    : 'Tous les scores et classements sont visibles. Le réactiver remasque toute l’édition, matchs déjà vus compris.';

  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-2xl border px-3 py-2.5 ${antiSpoiler ? 'border-glow-cyan/30 bg-glow-cyan/[0.06]' : 'border-white/10 bg-white/[0.03]'}`}
      data-testid="arena-spoiler-bar"
      data-active={antiSpoiler}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${antiSpoiler ? 'bg-glow-cyan/15 text-glow-cyan' : 'bg-white/5 text-white/60'}`}>
        {antiSpoiler ? <EyeOff size={18} /> : <Eye size={18} />}
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-bold">Anti-spoiler {antiSpoiler ? 'activé' : 'désactivé'}</p>
        <p className="text-xs text-white/60">{detail}</p>
      </div>
      {pending ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmer">
          <span className="text-xs font-semibold text-amber-200">{pending === 'disable' ? 'Tout afficher, y compris les classements ?' : `Révéler ${plural(unseen, 'résultat')} ?`}</span>
          <button type="button" disabled={busy} onClick={confirm} className="rounded-xl bg-amber-300 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40" data-testid="arena-spoiler-confirm">
            Confirmer
          </button>
          <button type="button" onClick={() => setPending(null)} className={actionClass}>
            Annuler
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {antiSpoiler && unseen > 0 && (
            <button type="button" disabled={busy} onClick={() => setPending('reveal-all')} className={actionClass} data-testid="arena-reveal-all">
              Tout révéler
            </button>
          )}
          {antiSpoiler && revealed > 0 && (
            <button type="button" disabled={busy} onClick={onConceal} className={actionClass} data-testid="arena-conceal">
              Remasquer tout
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (antiSpoiler ? setPending('disable') : onToggle(true))}
            aria-pressed={antiSpoiler}
            data-testid="arena-spoiler-toggle"
            className={antiSpoiler ? actionClass : 'rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40'}
          >
            {antiSpoiler ? 'Désactiver' : 'Activer l’anti-spoiler'}
          </button>
        </div>
      )}
    </div>
  );
}
