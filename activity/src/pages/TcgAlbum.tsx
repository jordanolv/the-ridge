import { ArrowLeftRight, BookOpen } from 'lucide-react';
import { useCallback, useState } from 'react';
import { TCG_RARITY_SYMBOLS, type TcgAlbumSet } from '../../../src/features/tcg/tcg.types';
import { MemberPicker } from '../components/stats/MemberPicker';
import { TcgDisplayCard } from '../components/tcg/TcgDisplayCard';
import { TradeComposer } from '../components/tcg/TradeComposer';
import { Card, CardTitle, LoadFailure, ProgressBar, Skeleton } from '../components/ui';
import { fetchStatsMembers } from '../lib/api';
import { formatNumber } from '../lib/format';
import type { Session } from '../lib/session';
import { fetchTcgAlbum, proposeTcgTrade } from '../lib/tcg-api';
import { useResource } from '../lib/use-resource';

function AlbumSet({ set }: { set: TcgAlbumSet }) {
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
            {card.display ? (
              <>
                <TcgDisplayCard entry={card.display} />
                {card.count > 1 && <span className="absolute right-1 top-1 rounded-full bg-night-950/85 px-2 py-0.5 text-xs font-bold text-white">×{card.count}</span>}
              </>
            ) : (
              <div
                aria-label={`Carte ${card.number} manquante`}
                className="flex h-[210px] w-[150px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-white/30"
              >
                <span className="text-lg">{TCG_RARITY_SYMBOLS[card.rarity]}</span>
                <span className="text-sm font-semibold">
                  {set.code} {String(card.number).padStart(3, '0')}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function TcgAlbum({
  session,
  myId,
  userId,
  onSelectMember,
  onTradeSent,
}: {
  session: Session;
  myId: string;
  userId?: string;
  onSelectMember: (userId: string) => void;
  onTradeSent: (message: string) => void;
}) {
  const load = useCallback(() => fetchTcgAlbum(session, userId), [session, userId]);
  const { resource, reload } = useResource(load);
  const loadMembers = useCallback(() => fetchStatsMembers(session), [session]);
  const { resource: members } = useResource(loadMembers);
  const [composing, setComposing] = useState(false);

  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
  if (resource.status !== 'ready') return <Skeleton className="h-72" />;
  const album = resource.data;
  const { owner } = album;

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
          {!owner.self && album.enabled && (
            <button
              type="button"
              onClick={() => setComposing(true)}
              className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-night-950 transition hover:brightness-110"
            >
              <ArrowLeftRight size={14} /> Proposer un échange
            </button>
          )}
        </div>
      </div>
      {album.notice === 'member-unavailable' && <p className="text-sm text-white/55">Ce membre n’est pas sur le serveur : voici ton album.</p>}
      {composing && !owner.self && (
        <TradeComposer
          session={session}
          partner={owner}
          submitLabel="Proposer l’échange"
          onSubmit={cards => proposeTcgTrade(session, { ...cards, toUserId: owner.id })}
          onDone={message => {
            setComposing(false);
            reload();
            onTradeSent(message);
          }}
          onCancel={() => setComposing(false)}
        />
      )}
      {album.sets.length === 0 ? (
        <p className="text-sm text-white/50">Aucune série publiée pour le moment.</p>
      ) : (
        album.sets.map(set => <AlbumSet key={set.id} set={set} />)
      )}
    </div>
  );
}
