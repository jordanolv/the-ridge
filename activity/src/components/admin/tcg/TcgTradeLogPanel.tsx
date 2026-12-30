import { useCallback, useEffect, useState } from 'react';
import { TCG_RARITY_SYMBOLS, type TcgTradeLogEntry } from '../../../../../src/features/tcg/tcg.types';
import { TRADE_STATUS_LABELS } from '../../../lib/tcg-trade-text';
import { ActionButton } from '../shared/AdminControls';

type LoadLog = () => Promise<TcgTradeLogEntry[]>;

const cards = (list: TcgTradeLogEntry['offered']) => list.map(card => `${TCG_RARITY_SYMBOLS[card.rarity]} ${card.title} (${card.label})`).join(', ');

const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function TcgTradeLogPanel({ load }: { load: LoadLog }) {
  const [entries, setEntries] = useState<TcgTradeLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blockedOnly, setBlockedOnly] = useState(false);

  const refresh = useCallback(() => {
    setError(null);
    load()
      .then(setEntries)
      .catch(() => setError('Journal des échanges indisponible.'));
  }, [load]);

  useEffect(refresh, [refresh]);

  if (error) return <p className="text-sm text-rose-200">{error}</p>;
  if (!entries) return <p className="text-sm text-white/55">Chargement du journal…</p>;
  const shown = blockedOnly ? entries.filter(entry => entry.status === 'blocked') : entries;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2 text-white/70">
          <input type="checkbox" checked={blockedOnly} onChange={event => setBlockedOnly(event.target.checked)} /> Seulement les tentatives bloquées
        </label>
        <ActionButton size="sm" onClick={refresh}>
          Actualiser
        </ActionButton>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-white/55">Aucun échange pour l’instant.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {shown.map(entry => (
            <li key={entry.id} className="flex flex-col gap-0.5 rounded-lg border border-white/5 px-3 py-2">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white/85">
                  {entry.from.displayName} → {entry.to.displayName}
                </span>
                <span className={`text-xs ${entry.status === 'blocked' || entry.status === 'failed' ? 'text-amber-200' : 'text-white/50'}`}>
                  {TRADE_STATUS_LABELS[entry.status]} · {when(entry.createdAt)}
                </span>
              </span>
              <span className="text-white/60">
                {cards(entry.offered)} ⇄ {cards(entry.requested)}
              </span>
              {entry.failure && <span className="text-xs text-amber-200/80">{entry.failure}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
