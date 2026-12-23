import { ArrowLeftRight, BookOpen, Check, CheckSquare, Recycle, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { previewRecycle, tradeableSelection, type TcgRecyclePreview } from '../../../src/features/tcg/tcg-selection';
import { TCG_RARITY_SYMBOLS, type TcgAlbumCard, type TcgAlbumSet, type TcgAlbumView, type TcgTradeMember } from '../../../src/features/tcg/tcg.types';
import { MemberPicker } from '../components/stats/MemberPicker';
import { CardActionMenu, type CardActions } from '../components/tcg/CardActionMenu';
import { CardInspector } from '../components/tcg/CardInspector';
import { RecycleConfirm, type RecycleLine } from '../components/tcg/RecycleConfirm';
import { TcgDisplayCard } from '../components/tcg/TcgDisplayCard';
import { TradeComposer, type TradeSelection } from '../components/tcg/TradeComposer';
import { Card, CardTitle, LoadFailure, ProgressBar, Skeleton } from '../components/ui';
import { fetchStatsMembers } from '../lib/api';
import { formatNumber, plural } from '../lib/format';
import type { Session } from '../lib/session';
import { fetchTcgAlbum, proposeTcgTrade, recycleTcgDuplicates } from '../lib/tcg-api';
import { useCoarsePointer } from '../lib/use-coarse-pointer';
import { useLongPress } from '../lib/use-long-press';
import { useResource } from '../lib/use-resource';

type Notify = (tone: 'success' | 'error', text: string) => void;

interface Composing {
  id: number;
  partner: TcgTradeMember | null;
  initial: Partial<TradeSelection>;
}

interface Recycling {
  preview: TcgRecyclePreview;
  lines: RecycleLine[];
}

const titleOf = (card: TcgAlbumCard) => card.display?.card.title ?? `Carte ${card.number}`;

function MissingCard({ code, card }: { code: string; card: TcgAlbumCard }) {
  return (
    <div
      aria-label={`Carte ${card.number} manquante`}
      className="flex h-[210px] w-[150px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-white/30"
    >
      <span className="text-lg">{TCG_RARITY_SYMBOLS[card.rarity]}</span>
      <span className="text-sm font-semibold">
        {code} {String(card.number).padStart(3, '0')}
      </span>
    </div>
  );
}

function OwnedCard({
  card,
  self,
  selecting,
  selected,
  menuOpen,
  actions,
  onPress,
  onOpenMenu,
  onCloseMenu,
}: {
  card: TcgAlbumCard;
  self: boolean;
  selecting: boolean;
  selected: boolean;
  menuOpen: boolean;
  actions: CardActions;
  onPress: () => void;
  onOpenMenu: () => void;
  onCloseMenu: () => void;
}) {
  const { consumeLongPress, handlers } = useLongPress(onOpenMenu);
  const button = useRef<HTMLButtonElement>(null);
  const title = titleOf(card);
  return (
    <>
      <button
        ref={button}
        type="button"
        data-testid="tcg-album-card"
        aria-label={`${title}${card.count > 1 ? `, ×${card.count}` : ''}`}
        aria-pressed={selecting ? selected : undefined}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => {
          if (!consumeLongPress()) onPress();
        }}
        onContextMenu={event => {
          event.preventDefault();
          onOpenMenu();
        }}
        onKeyDown={event => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          onOpenMenu();
        }}
        {...handlers}
        className={`block select-none rounded-xl transition [-webkit-touch-callout:none] ${selected ? 'ring-4 ring-cyan-300 ring-offset-2 ring-offset-night-950' : ''} ${selecting && !selected ? 'opacity-60' : ''}`}
      >
        <TcgDisplayCard entry={card.display!} />
      </button>
      {card.count > 1 && <span className="pointer-events-none absolute right-1 top-1 rounded-full bg-night-950/85 px-2 py-0.5 text-xs font-bold text-white">×{card.count}</span>}
      {selecting && (
        <span
          aria-hidden
          className={`pointer-events-none absolute left-1 top-1 grid h-6 w-6 place-items-center rounded-full border-2 ${selected ? 'border-cyan-300 bg-cyan-300 text-night-950' : 'border-white/70 bg-night-950/60'}`}
        >
          {selected && <Check size={14} strokeWidth={3} />}
        </span>
      )}
      {menuOpen && (
        <CardActionMenu
          title={title}
          spare={self ? card.spare : null}
          tradeable={card.tradeable}
          tradeLabel={self ? 'Échanger' : 'Demander en échange'}
          selected={selected}
          actions={actions}
          trigger={button}
          onClose={onCloseMenu}
        />
      )}
    </>
  );
}

function AlbumSet({ set, children }: { set: TcgAlbumSet; children: (card: TcgAlbumCard) => ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        icon={<span aria-hidden>{set.icon || '🃏'}</span>}
        aside={
          <span className="text-sm text-white/60">
            {formatNumber(set.owned)}/{formatNumber(set.total)}
          </span>
        }
      >
        {set.name}
      </CardTitle>
      <ProgressBar value={set.owned} max={Math.max(1, set.total)} />
      <ul className="flex flex-wrap justify-center gap-3 sm:justify-start">
        {set.cards.map(card => (
          <li key={card.id} className="relative">
            {card.display ? children(card) : <MissingCard code={set.code} card={card} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SelectionBar({
  album,
  selected,
  onRecycle,
  onTrade,
  onClear,
}: {
  album: TcgAlbumView;
  selected: TcgAlbumCard[];
  onRecycle: (preview: TcgRecyclePreview) => void;
  onTrade: (cardIds: string[]) => void;
  onClear: () => void;
}) {
  const self = album.owner.self;
  const preview = previewRecycle(selected, album.recycle.fragments);
  const tradeIds = tradeableSelection(selected);
  const tooMany = tradeIds.length > album.trade.maxCards;
  const hint =
    selected.length === 0
      ? 'Touche des cartes pour les ajouter à la sélection.'
      : tooMany
        ? `Un échange porte sur ${album.trade.maxCards} cartes au plus : retire-en ${tradeIds.length - album.trade.maxCards}.`
        : tradeIds.length < selected.length
          ? 'Les Secrètes Or et les cartes déjà proposées ne partent pas en échange.'
          : null;
  return (
    <div role="toolbar" aria-label="Cartes sélectionnées" className="sticky bottom-24 z-20 md:bottom-4">
      <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-night-900/95 p-3 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-sm font-semibold">
            {plural(selected.length, 'carte')} sélectionnée{selected.length > 1 ? 's' : ''}
          </span>
          {self && (
            <button
              type="button"
              disabled={preview.cards === 0}
              onClick={() => onRecycle(preview)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-white/85 transition enabled:hover:bg-white/5 disabled:opacity-40"
            >
              <Recycle size={14} /> {preview.cards > 0 ? `Recycler ${plural(preview.cards, 'double')} · +${formatNumber(preview.fragments)} 🧩` : 'Aucun double'}
            </button>
          )}
          <button
            type="button"
            disabled={tradeIds.length === 0 || tooMany}
            onClick={() => onTrade(tradeIds)}
            className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:bg-white/10 disabled:text-white/40"
          >
            <ArrowLeftRight size={14} /> {self ? 'Proposer un échange' : 'Demander en échange'}
          </button>
          <button type="button" onClick={onClear} aria-label="Quitter la sélection" className="grid h-11 w-11 place-items-center rounded-xl text-white/60 hover:bg-white/5 hover:text-white">
            <X size={16} />
          </button>
        </div>
        {hint && <p className="text-xs text-white/50">{hint}</p>}
      </div>
    </div>
  );
}

export function TcgAlbum({
  session,
  myId,
  userId,
  onSelectMember,
  onNotice,
}: {
  session: Session;
  myId: string;
  userId?: string;
  onSelectMember: (userId: string) => void;
  onNotice: Notify;
}) {
  const load = useCallback(() => fetchTcgAlbum(session, userId), [session, userId]);
  const { resource, reload } = useResource(load);
  const loadMembers = useCallback(() => fetchStatsMembers(session), [session]);
  const { resource: members } = useResource(loadMembers);
  const [composing, setComposing] = useState<Composing | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<TcgAlbumCard | null>(null);
  const [recycling, setRecycling] = useState<Recycling | null>(null);
  const [recycleBusy, setRecycleBusy] = useState(false);
  const composer = useRef<HTMLDivElement>(null);
  const composerOpenings = useRef(0);
  const coarsePointer = useCoarsePointer();
  const [viewedUser, setViewedUser] = useState(userId);
  if (viewedUser !== userId) {
    setViewedUser(userId);
    setComposing(null);
    setSelecting(false);
    setSelected([]);
    setMenuFor(null);
    setInspecting(null);
    setRecycling(null);
  }
  const openComposer = (partner: TcgTradeMember | null, initial: Partial<TradeSelection>) => setComposing({ id: ++composerOpenings.current, partner, initial });
  const closeMenu = useCallback(() => setMenuFor(null), []);
  const closeInspector = useCallback(() => setInspecting(null), []);

  useEffect(() => {
    if (composing) composer.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [composing]);

  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
  if (resource.status !== 'ready') return <Skeleton className="h-72" />;
  const album = resource.data;
  const { owner } = album;
  const ownedCards = album.sets.flatMap(set => set.cards.filter(card => card.display));
  const byId = new Map(ownedCards.map(card => [card.id, card]));
  const selectedCards = selected.flatMap(id => (byId.has(id) ? [byId.get(id)!] : []));

  const exitSelection = () => {
    setSelecting(false);
    setSelected([]);
  };
  const toggle = (cardId: string) => setSelected(current => (current.includes(cardId) ? current.filter(id => id !== cardId) : [...current, cardId]));
  const startSelection = (cardId: string) => {
    setMenuFor(null);
    setSelecting(true);
    setSelected(current => (current.includes(cardId) ? current : [...current, cardId]));
  };
  const trade = (cardIds: string[]) => {
    if (owner.self) openComposer(null, { offered: cardIds });
    else openComposer(owner, { requested: cardIds });
    exitSelection();
  };
  const askRecycle = (cards: TcgAlbumCard[], preview = previewRecycle(cards, album.recycle.fragments)) =>
    setRecycling({
      preview,
      lines: cards.filter(card => card.spare > 0).map(card => ({ id: card.id, title: titleOf(card), rarity: card.rarity, spare: card.spare })),
    });

  const recycle = async (preview: TcgRecyclePreview) => {
    setRecycleBusy(true);
    try {
      const result = await recycleTcgDuplicates(session, preview.cardIds);
      if (!result.ok) onNotice('error', 'Le TCG n’est pas encore ouvert.');
      else if (result.cards === 0) onNotice('error', 'Plus aucun double à recycler dans cette sélection.');
      else
        onNotice(
          'success',
          `${plural(result.cards, 'double')} recyclé${result.cards > 1 ? 's' : ''} · +${plural(result.fragmentsGained, 'fragment')}${result.boostersGained > 0 ? ` · ${plural(result.boostersGained, 'booster')} au choix` : ''}`,
        );
    } catch {
      onNotice('error', 'Recyclage interrompu : réessaie, rien ne sera recyclé deux fois.');
    } finally {
      setRecycleBusy(false);
      setRecycling(null);
      exitSelection();
      reload();
    }
  };

  const actionsFor = (card: TcgAlbumCard): CardActions => ({
    onInspect: () => setInspecting(card),
    onSelect: () => (selected.includes(card.id) ? toggle(card.id) : startSelection(card.id)),
    onRecycle: owner.self && !selecting ? () => askRecycle([card]) : undefined,
    onTrade: album.enabled && !selecting ? () => trade([card.id]) : undefined,
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
          <BookOpen size={18} /> {owner.self ? 'Mon album' : `Album de ${owner.displayName}`}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-60">
            <MemberPicker members={members.status === 'ready' ? members.data.members : null} selected={owner} myId={myId} onSelect={onSelectMember} />
          </div>
          {ownedCards.length > 0 && (
            <button
              type="button"
              aria-pressed={selecting}
              onClick={() => (selecting ? exitSelection() : setSelecting(true))}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-semibold transition ${selecting ? 'border-cyan-300/60 bg-cyan-300/15 text-cyan-100' : 'border-white/15 text-white/85 hover:bg-white/5'}`}
            >
              <CheckSquare size={14} /> {selecting ? 'Terminer' : 'Sélectionner'}
            </button>
          )}
          {!owner.self && album.enabled && (
            <button
              type="button"
              onClick={() => openComposer(owner, {})}
              className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-night-950 transition hover:brightness-110"
            >
              <ArrowLeftRight size={14} /> Proposer un échange
            </button>
          )}
        </div>
      </div>
      {album.notice === 'member-unavailable' && <p className="text-sm text-white/55">Ce membre n’est pas sur le serveur : voici ton album.</p>}
      {ownedCards.length > 0 && !selecting && <p className="text-xs text-white/40">{coarsePointer ? 'Appui : inspecter · Appui long : actions' : 'Clic gauche : inspecter · Clic droit : actions'}</p>}
      {composing && (
        <div ref={composer} className="relative z-20 scroll-mt-24">
          <TradeComposer
            key={composing.id}
            session={session}
            partner={composing.partner}
            members={members.status === 'ready' ? members.data.members : null}
            myId={myId}
            initial={composing.initial}
            submitLabel="Proposer l’échange"
            onSubmit={(partner, cards) => proposeTcgTrade(session, { ...cards, toUserId: partner.id })}
            onDone={message => {
              setComposing(null);
              reload();
              onNotice('success', message);
            }}
            onCancel={() => setComposing(null)}
          />
        </div>
      )}
      {album.sets.length === 0 ? (
        <p className="text-sm text-white/50">Aucune série publiée pour le moment.</p>
      ) : (
        album.sets.map(set => (
          <AlbumSet key={set.id} set={set}>
            {card => (
              <OwnedCard
                card={card}
                self={owner.self}
                selecting={selecting}
                selected={selected.includes(card.id)}
                menuOpen={menuFor === card.id}
                actions={actionsFor(card)}
                onPress={() => (selecting ? toggle(card.id) : setInspecting(card))}
                onOpenMenu={() => setMenuFor(card.id)}
                onCloseMenu={closeMenu}
              />
            )}
          </AlbumSet>
        ))
      )}
      {selecting && <SelectionBar album={album} selected={selectedCards} onRecycle={preview => askRecycle(selectedCards, preview)} onTrade={trade} onClear={exitSelection} />}
      {inspecting?.display && <CardInspector entry={inspecting.display} count={inspecting.count} onClose={closeInspector} />}
      {recycling && (
        <RecycleConfirm
          preview={recycling.preview}
          lines={recycling.lines}
          perBooster={album.recycle.perBooster}
          busy={recycleBusy}
          onConfirm={() => void recycle(recycling.preview)}
          onCancel={() => setRecycling(null)}
        />
      )}
    </div>
  );
}
