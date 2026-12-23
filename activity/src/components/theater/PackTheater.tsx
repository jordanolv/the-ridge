import { Package } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SHOW_SPEEDS, type ActivityUser, type PackShow } from '../../../../src/features/activity/activity.types';
import { segmentAt, type ShowSegment } from '../../../../src/features/activity/pack-show.timeline';
import { serverNow, setSpeed, skip, useLive } from '../../lib/live';
import { openAndPlay, signalRevealed, useOpening } from '../../lib/opening';
import type { Session } from '../../lib/session';
import { Avatar } from '../Avatar';
import type { LngLat } from '../../lib/mapbox';
import { MountainMap, type CameraShot, type SummitMarker } from './MountainMap';
import { FloatingReactions, ReactionBar } from './Reactions';
import { CardBack, CardFront, PackStage, SummaryStage, isPremium } from './stages';

const TICK_MS = 100;
const REVEAL_IMPACT_MS = 900;

function useServerClock(running: boolean): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const position = (card: PackShow['cards'][number]): LngLat | null => (card.lat !== null && card.lng !== null ? [card.lng, card.lat] : null);

const segmentKey = (show: PackShow, segment: ShowSegment) => `${show.id}:${segment.kind}:${'card' in segment ? segment.card : ''}`;

function shotFor(show: PackShow, segment: ShowSegment, remaining: number): CameraShot {
  // Le globe de l'intro repartirait de zéro à chaque changement de vitesse ; les autres plans reprennent d'où ils sont.
  const id = segment.kind === 'intro' ? segmentKey(show, segment) : `${segmentKey(show, segment)}:${show.speed}`;
  const points = show.cards.map(position).filter((p): p is LngLat => p !== null);
  const first = points[0] ?? [0, 20];

  if (segment.kind === 'intro') return { id, kind: 'globe', center: first, duration: remaining };
  if (segment.kind === 'summary') return { id, kind: 'overview', points, duration: Math.min(remaining, 3000) };

  const target = position(show.cards[segment.card]);
  if (!target) return { id, kind: 'globe', center: first, duration: remaining };
  if (segment.kind === 'reveal') return { id, kind: 'orbit', degrees: 28, duration: remaining };
  return { id, kind: 'fly', center: target, elevation: show.cards[segment.card].elevation, bearing: ((segment.card * 67) % 120) - 60, duration: remaining };
}

function revealedCount(show: PackShow, segment: ShowSegment): number {
  if (segment.kind === 'summary') return show.cards.length;
  if (segment.kind === 'reveal') return segment.card + 1;
  return segment.kind === 'flight' ? segment.card : 0;
}

function revealedMarkers(show: PackShow, segment: ShowSegment): SummitMarker[] {
  return show.cards.slice(0, revealedCount(show, segment)).flatMap((card, index) => {
    const at = position(card);
    return at ? [{ id: `${index}`, position: at, color: card.color }] : [];
  });
}

function ProgressDots({ show, segment }: { show: PackShow; segment: ShowSegment }) {
  const revealed = revealedCount(show, segment);
  return (
    <div className="flex gap-1.5">
      {show.cards.map((card, index) => (
        <span key={index} className="h-1.5 w-5 rounded-full transition-colors duration-500" style={{ backgroundColor: index < revealed ? card.color : 'rgba(255,255,255,0.18)' }} />
      ))}
    </div>
  );
}

function NextPacks({ session, show }: { session: Session; show: PackShow }) {
  const { opening, packs } = useOpening();
  const available = packs.filter(pack => pack.owned > 0).sort((a, b) => Number(b.id === show.tier) - Number(a.id === show.tier));
  if (available.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {available.map(pack => (
        <button
          key={pack.id}
          onClick={() => void openAndPlay(session, pack.id)}
          disabled={opening !== null}
          className="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold text-night-950 shadow-lg transition enabled:hover:brightness-110 disabled:opacity-60"
          style={{ background: `linear-gradient(90deg, ${pack.color}, #67e8f9)` }}
        >
          <Package size={15} /> {opening === pack.id ? 'Ouverture…' : `${pack.id === show.tier ? 'Encore un' : 'Ouvrir un'} ${pack.label} · ${pack.owned}`}
        </button>
      ))}
    </div>
  );
}

function SpeedButtons({ show }: { show: PackShow }) {
  return (
    <div className="flex overflow-hidden rounded-xl border border-white/15 bg-night-950/40">
      {SHOW_SPEEDS.map(speed => {
        const active = show.speed === speed;
        return (
          <button
            key={speed}
            onClick={() => !active && setSpeed(show, speed)}
            aria-pressed={active}
            className={`px-2.5 py-1.5 text-sm font-bold transition ${active ? 'bg-white text-night-950' : 'text-white/80 hover:bg-white/10'}`}
          >
            ×{speed}
          </button>
        );
      })}
    </div>
  );
}

function Theater({ session, show, now, mapboxToken, onHide }: { session: Session; show: PackShow; now: number; mapboxToken: string | null; onHide: () => void }) {
  const { reactions } = useLive();
  const { segment, elapsed, speed } = segmentAt(show, now)!;
  const key = segmentKey(show, segment);
  const remaining = (segment.duration - elapsed) / speed;
  // Calculé à l'entrée du segment : un joueur qui arrive en cours de route rattrape le même plan.
  const shot = useMemo(() => shotFor(show, segment, remaining), [key, speed]);
  const markers = useMemo(() => revealedMarkers(show, segment), [key]);

  const card = 'card' in segment ? show.cards[segment.card] : null;
  const impact = segment.kind === 'reveal' && card !== null && elapsed < REVEAL_IMPACT_MS;
  const progress = Math.min(1, elapsed / segment.duration);
  const onSummary = segment.kind === 'summary';

  useEffect(() => {
    if (onSummary) signalRevealed(session, show);
  }, [onSummary, session, show]);

  return (
    <div className={`theater-enter fixed inset-0 z-50 overflow-hidden bg-night-950 ${impact && isPremium(card) ? 'screen-shake' : ''}`}>
      <div className="starfield absolute inset-0" style={{ '--tint': show.tierColor } as React.CSSProperties} />
      {mapboxToken && <MountainMap token={mapboxToken} shot={shot} markers={markers} />}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(7,8,20,0.8))]" />
      {impact && <div key={key} className="reveal-flash pointer-events-none absolute inset-0" style={{ '--tint': card.color } as React.CSSProperties} />}

      <header className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-night-950/90 to-transparent p-4 pb-10 pt-below-overlay-4">
        <Avatar userId={show.opener.id} name={show.opener.displayName} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm sm:text-base">
            <span className="font-bold">Tu ouvres</span> un pack{' '}
            <span className="font-bold" style={{ color: show.tierColor }}>
              {show.tierLabel}
            </span>
            {speed > 1 && <span className="ml-2 rounded-md bg-white/15 px-1.5 py-0.5 text-xs font-bold">×{speed}</span>}
          </p>
          <div className="mt-1.5">
            <ProgressDots show={show} segment={segment} />
          </div>
        </div>
        {!onSummary && <SpeedButtons show={show} />}
        {onSummary ? (
          <button onClick={onHide} className="rounded-xl border border-white/15 bg-night-950/40 px-3 py-1.5 text-sm font-semibold text-white/80 transition hover:bg-white/10">
            Fermer
          </button>
        ) : (
          <button onClick={() => skip(show)} className="rounded-xl border border-white/15 bg-night-950/40 px-3 py-1.5 text-sm font-semibold text-white/80 transition hover:bg-white/10">
            Passer
          </button>
        )}
      </header>

      <div className={`absolute inset-x-0 bottom-24 top-below-overlay-24 flex justify-center px-4 ${segment.kind === 'intro' ? 'items-center' : 'items-end'}`}>
        {segment.kind === 'intro' && <PackStage show={show} progress={progress} />}
        {segment.kind === 'flight' && card && <CardBack key={key} card={card} index={segment.card} total={show.cards.length} progress={progress} />}
        {segment.kind === 'reveal' && card && <CardFront key={key} card={card} />}
        {segment.kind === 'summary' && (
          <div className="flex w-full flex-col items-center gap-3">
            <SummaryStage show={show} />
            <NextPacks session={session} show={show} />
          </div>
        )}
      </div>

      <FloatingReactions reactions={reactions} />
      <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center">
        <ReactionBar />
      </div>
    </div>
  );
}

const withId = (set: ReadonlySet<string>, id: string) => new Set(set).add(id);

export function PackTheater({ session, me, mapboxToken, onOwnShowEnd }: { session: Session; me: ActivityUser; mapboxToken: string | null; onOwnShowEnd: () => void }) {
  const { shows } = useLive();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const now = useServerClock(shows.length > 0);
  const started = shows.filter(show => show.opener.id === me.id && !dismissed.has(show.id) && segmentAt(show, now) !== null);
  const current = started.find(show => !started.some(other => other.startsAt > show.startsAt)) ?? null;

  const currentId = current?.id ?? null;
  const previousShow = useRef<string | null>(null);
  useEffect(() => {
    if (previousShow.current && previousShow.current !== currentId) onOwnShowEnd();
    previousShow.current = currentId;
  }, [currentId, onOwnShowEnd]);

  if (!current) return null;

  return <Theater key={current.id} session={session} show={current} now={now} mapboxToken={mapboxToken} onHide={() => setDismissed(withId(dismissed, current.id))} />;
}
