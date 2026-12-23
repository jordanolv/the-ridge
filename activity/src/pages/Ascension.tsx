import { Keyboard, MountainSnow, Play, Smartphone, Timer, Trophy } from 'lucide-react';
import { lazy, Suspense, useCallback, useState } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { AscensionLeaderboard, AscensionLeaderboardEntry } from '../../../src/features/ascension/ascension.types';
import { formatRunTime } from '../../../src/features/ascension/game/run-time';
import { Avatar } from '../components/Avatar';
import { GameBoundary } from '../game/ascension/GameBoundary';
import { Card, CardTitle, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { fetchAscensionLeaderboard } from '../lib/api';
import { formatNumber } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';

const AscensionGame = lazy(() => import('../game/ascension/AscensionGame'));

const MEDALS = ['🥇', '🥈', '🥉'];

function Row({ entry, mine }: { entry: AscensionLeaderboardEntry; mine: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mine ? 'bg-glow-violet/15 shadow-[inset_0_0_0_1px_rgba(167,139,250,0.35)]' : 'bg-white/[0.03]'}`}>
      <span className="w-7 text-center text-sm font-bold tabular-nums text-white/60">{MEDALS[entry.rank - 1] ?? entry.rank}</span>
      <Avatar userId={entry.userId} name={entry.displayName} size={30} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {entry.displayName}
        {mine && <span className="ml-2 text-xs font-semibold text-glow-violet">toi</span>}
      </span>
      <span className="font-mono text-sm font-semibold tabular-nums text-white/85">{formatRunTime(entry.bestMs)}</span>
    </li>
  );
}

function Leaderboard({ board, myId }: { board: AscensionLeaderboard; myId: string }) {
  const meOutside = board.me && !board.top.some(entry => entry.userId === myId) ? board.me : null;
  return (
    <Card delay={120} className="flex flex-col">
      <CardTitle icon={<Trophy size={16} />} aside={<span className="text-xs text-white/45">{formatNumber(board.players)} au sommet</span>}>
        Classement — {board.course.name}
      </CardTitle>
      {board.top.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/55">Personne n'a encore atteint le sommet. À toi d'ouvrir la voie !</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {board.top.map(entry => (
            <Row key={entry.userId} entry={entry} mine={entry.userId === myId} />
          ))}
          {meOutside && (
            <>
              <li className="text-center text-xs text-white/35">…</li>
              <Row entry={meOutside} mine />
            </>
          )}
        </ol>
      )}
    </Card>
  );
}

function Controls() {
  return (
    <div className="grid gap-3 text-sm text-white/70 sm:grid-cols-2">
      <div className="flex gap-3 rounded-xl bg-white/[0.04] p-3">
        <Keyboard size={18} className="mt-0.5 shrink-0 text-glow-cyan" />
        <p>
          <b className="text-white">←→</b> ou <b className="text-white">Q D</b> pour bouger, <b className="text-white">Espace</b> pour sauter. Pousse vers une paroi en l'air (ou <b className="text-white">↑</b> au sol) pour
          t'accrocher, <b className="text-white">↑↓</b> pour grimper.
        </p>
      </div>
      <div className="flex gap-3 rounded-xl bg-white/[0.04] p-3">
        <Smartphone size={18} className="mt-0.5 shrink-0 text-glow-cyan" />
        <p>Sur mobile : glisse le pouce à gauche pour te déplacer et grimper, touche la droite de l'écran pour sauter.</p>
      </div>
    </div>
  );
}

export function Ascension({ session, me }: { session: Session; me: ActivityUser }) {
  const load = useCallback(() => fetchAscensionLeaderboard(session), [session]);
  const { resource, reload } = useResource(load);
  const [playing, setPlaying] = useState(false);
  const best = resource.status === 'ready' ? resource.data.me : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Ascension" subtitle="Grimpe la montagne le plus vite possible, sans perdre ton souffle." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card delay={60} className="flex flex-col gap-4">
          <div className="flex items-start gap-4">
            <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-glow-cyan/30 to-glow-violet/30">
              <MountainSnow size={28} className="text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-black tracking-tight">Le Ridge</h2>
              <p className="text-sm text-white/60">Contreforts, grande falaise, arête du vent et couloir des avalanches : ton endurance fond dès que tu t'accroches, elle revient sur les rebords.</p>
            </div>
          </div>
          <Controls />
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setPlaying(true)}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-5 py-3 font-bold text-night-950 shadow-lg shadow-glow-violet/20 transition hover:brightness-110"
            >
              <Play size={18} fill="currentColor" /> Lancer l'ascension
            </button>
            {best && (
              <span className="flex items-center gap-1.5 text-sm text-white/60">
                <Timer size={15} /> Ton record : <b className="font-mono text-white">{formatRunTime(best.bestMs)}</b> ({best.rank === 1 ? '1er' : `${best.rank}e`})
              </span>
            )}
          </div>
        </Card>

        {resource.status === 'loading' && <Skeleton className="h-80" />}
        {resource.status === 'error' && <LoadFailure onRetry={reload} />}
        {resource.status === 'ready' && <Leaderboard board={resource.data} myId={me.id} />}
      </div>

      {playing && (
        <GameBoundary onExit={() => setPlaying(false)}>
          <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-night-950 text-white/60">Préparation de la montagne…</div>}>
            <AscensionGame session={session} me={me} onExit={() => setPlaying(false)} onRecorded={reload} />
          </Suspense>
        </GameBoundary>
      )}
    </div>
  );
}
