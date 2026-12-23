import { ArrowLeftRight, Check, Minus, TriangleAlert, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import type { StatsMember } from '../../../../src/features/activity/activity.types';
import { tradeBalance } from '../../../../src/features/tcg/tcg-selection';
import type { TcgAlbumCard, TcgAlbumView, TcgTradeMember, TcgTradeResult } from '../../../../src/features/tcg/tcg.types';
import type { Session } from '../../lib/session';
import { fetchTcgAlbum, type TcgTradeCards } from '../../lib/tcg-api';
import { cardLabel, tradeBalanceText, tradeErrorText } from '../../lib/tcg-trade-text';
import { useResource } from '../../lib/use-resource';
import { MemberPicker } from '../stats/MemberPicker';
import { Card, CardTitle, LoadFailure, Skeleton } from '../ui';

type Side = 'offered' | 'requested';

interface Pickable {
  card: TcgAlbumCard;
  title: string;
  label: string;
}

const pickable = (album: TcgAlbumView): Pickable[] =>
  album.sets.flatMap(set =>
    set.cards
      .filter(card => card.tradeable > 0 && card.display)
      .map(card => ({ card, title: card.display!.card.title, label: `${set.code} ${String(card.number).padStart(3, '0')}` })),
  );

function CardPicker({
  title,
  cards,
  picked,
  full,
  onPick,
}: {
  title: string;
  cards: Pickable[];
  picked: string[];
  full: boolean;
  onPick: (cardId: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/50">{title}</p>
      {cards.length === 0 ? (
        <p className="text-sm text-white/45">Aucune carte échangeable.</p>
      ) : (
        <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
          {cards.map(({ card, title: cardTitle, label }) => {
            const used = picked.filter(id => id === card.id).length;
            return (
              <li key={card.id}>
                <button
                  type="button"
                  onClick={() => onPick(card.id)}
                  disabled={full || used >= card.tradeable}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-left text-sm transition enabled:hover:bg-white/5 disabled:opacity-40"
                >
                  <span className="min-w-0 truncate">{cardLabel({ title: cardTitle, rarity: card.rarity })}</span>
                  <span className="shrink-0 text-xs text-white/45">
                    {label} · {card.tradeable - used} dispo
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Picked({ ids, cards, onRemove }: { ids: string[]; cards: Map<string, Pickable>; onRemove: (index: number) => void }) {
  if (ids.length === 0) return <p className="text-sm text-white/40">Rien pour l’instant.</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {ids.map((id, index) => {
        const entry = cards.get(id);
        return (
          <li key={`${id}:${index}`}>
            <button
              type="button"
              onClick={() => onRemove(index)}
              aria-label={`Retirer ${entry?.title ?? 'la carte'}`}
              className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 hover:bg-white/15"
            >
              {entry ? cardLabel({ title: entry.title, rarity: entry.card.rarity }) : 'Carte'} <Minus size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export interface TradeSelection {
  offered: string[];
  requested: string[];
}

interface ComposerProps {
  session: Session;
  counterTradeId?: string;
  initial?: Partial<TradeSelection>;
  submitLabel: string;
  onSubmit: (partner: TcgTradeMember, cards: TcgTradeCards) => Promise<TcgTradeResult>;
  onDone: (message: string) => void;
  onCancel: () => void;
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Fermer" className="rounded-lg p-1 text-white/55 hover:bg-white/5 hover:text-white">
      <X size={16} />
    </button>
  );
}

function BalanceIndicator({ offered, requested, tolerance, maxCards }: { offered: TcgAlbumCard[]; requested: TcgAlbumCard[]; tolerance: number; maxCards: number }) {
  const balance = tradeBalance(
    offered.map(card => card.rarity),
    requested.map(card => card.rarity),
    tolerance,
    maxCards,
  );
  const ok = balance === 'equivalent';
  return (
    <span
      role="status"
      data-balance={balance}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${ok ? 'bg-emerald-500/15 text-emerald-200' : balance === 'empty' ? 'bg-white/5 text-white/50' : 'bg-amber-500/15 text-amber-200'}`}
    >
      {ok ? <Check size={13} /> : balance !== 'empty' && <TriangleAlert size={13} />}
      {tradeBalanceText(balance, tolerance, maxCards)}
    </span>
  );
}

export function TradeComposer({
  partner,
  members,
  myId,
  ...props
}: ComposerProps & {
  partner: TcgTradeMember | null;
  members?: StatsMember[] | null;
  myId?: string;
}) {
  const [chosen, setChosen] = useState<TcgTradeMember | null>(partner);
  if (chosen) return <TradeComposerBody key={chosen.id} {...props} partner={chosen} />;
  const others = (members ?? []).filter(member => member.id !== myId);
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle icon={<ArrowLeftRight size={16} />} aside={<CloseButton onClick={props.onCancel} />}>
        Proposer un échange
      </CardTitle>
      <p className="text-sm text-white/55">Avec qui ? Tu choisiras ensuite ses cartes en retour.</p>
      <div className="max-w-sm">
        <MemberPicker
          members={members ? others : null}
          selected={{ id: '', displayName: 'Choisis un membre' }}
          myId={myId ?? ''}
          onSelect={userId => {
            const member = others.find(candidate => candidate.id === userId);
            if (member) setChosen({ id: member.id, displayName: member.displayName });
          }}
        />
      </div>
    </Card>
  );
}

function TradeComposerBody({
  session,
  partner,
  counterTradeId,
  initial,
  submitLabel,
  onSubmit,
  onDone,
  onCancel,
}: ComposerProps & { partner: TcgTradeMember }) {
  const load = useCallback(
    () => Promise.all([fetchTcgAlbum(session), fetchTcgAlbum(session, partner.id, counterTradeId)]),
    [session, partner.id, counterTradeId],
  );
  const { resource, reload } = useResource(load);
  const [selection, setSelection] = useState<Record<Side, string[]>>({ offered: initial?.offered ?? [], requested: initial?.requested ?? [] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(crypto.randomUUID());

  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
  if (resource.status !== 'ready') return <Skeleton className="h-64" />;

  const [mine, theirs] = resource.data;
  if (theirs.notice === 'member-unavailable') {
    return (
      <Card>
        <p className="text-sm text-white/60">Ce membre n’est pas disponible pour un échange.</p>
      </Card>
    );
  }
  const { maxCards, tolerance } = mine.trade;
  const myCards = pickable(mine);
  const theirCards = pickable(theirs);
  const mineById = new Map(myCards.map(entry => [entry.card.id, entry]));
  const theirsById = new Map(theirCards.map(entry => [entry.card.id, entry]));
  const picked = (side: Side) => {
    const source = side === 'offered' ? mineById : theirsById;
    return selection[side].flatMap(id => (source.has(id) ? [source.get(id)!.card] : []));
  };
  const [offered, requested] = [picked('offered'), picked('requested')];
  const balanced = tradeBalance(
    offered.map(card => card.rarity),
    requested.map(card => card.rarity),
    tolerance,
    maxCards,
  ) === 'equivalent';

  const pick = (side: Side, cardId: string) => {
    requestId.current = crypto.randomUUID();
    setSelection(current => ({ ...current, [side]: [...current[side], cardId] }));
  };
  const remove = (side: Side, index: number) => {
    requestId.current = crypto.randomUUID();
    const kept = (side === 'offered' ? offered : requested).filter((_, position) => position !== index).map(card => card.id);
    setSelection(current => ({ ...current, [side]: kept }));
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await onSubmit(partner, { requestId: requestId.current, offered: offered.map(card => card.id), requested: requested.map(card => card.id) });
      if ('reason' in result) setError(tradeErrorText(result));
      else onDone(`Offre envoyée à ${partner.displayName}, valable 72 h.`);
    } catch {
      setError('Envoi interrompu : réessaie, l’offre ne sera pas envoyée deux fois.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle
        icon={<ArrowLeftRight size={16} />}
        aside={<CloseButton onClick={onCancel} />}
      >
        Échange avec {partner.displayName}
      </CardTitle>
      <p className="text-sm text-white/55">
        Autant de cartes de chaque côté (jusqu’à {maxCards}), {tolerance === 0 ? 'de même rareté' : `à ${tolerance} rareté${tolerance > 1 ? 's' : ''} d’écart au plus`}, carte pour carte. Les
        Secrètes Or ne s’échangent pas, tes cartes proposées restent réservées jusqu’à la réponse.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Tu donnes</p>
          <Picked ids={offered.map(card => card.id)} cards={mineById} onRemove={index => remove('offered', index)} />
          <CardPicker title="Tes cartes" cards={myCards} picked={selection.offered} full={selection.offered.length >= maxCards} onPick={id => pick('offered', id)} />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Tu reçois</p>
          <Picked ids={requested.map(card => card.id)} cards={theirsById} onRemove={index => remove('requested', index)} />
          <CardPicker
            title={`Cartes de ${partner.displayName}`}
            cards={theirCards}
            picked={selection.requested}
            full={selection.requested.length >= maxCards}
            onPick={id => pick('requested', id)}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/15 px-4 py-2 text-sm text-rose-200">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!balanced || busy}
          className="rounded-xl bg-white px-5 py-2 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:bg-white/10 disabled:text-white/40"
        >
          {busy ? 'Envoi…' : submitLabel}
        </button>
        <BalanceIndicator offered={offered} requested={requested} tolerance={tolerance} maxCards={maxCards} />
      </div>
    </Card>
  );
}
