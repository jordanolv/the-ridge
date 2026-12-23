import { Eye, SkipForward, Trophy, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KickoffEntrantView, KickoffGameReplay, KickoffGameStats, KickoffMatchDetail, KickoffSide } from '../../../../src/features/kickoff/kickoff.types';
import { fetchKickoffMatch, revealKickoff } from '../../lib/kickoff-api';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import { LoadFailure, Skeleton } from '../ui';
import { CarSprite } from './CarSprite';
import { ReplayPlayer, type ReplaySpeed } from './ReplayPlayer';

const STAT_ROWS: { key: keyof KickoffGameStats; label: string }[] = [
  { key: 'goals', label: 'Buts' },
  { key: 'shots', label: 'Tirs cadrés' },
  { key: 'saves', label: 'Arrêts' },
  { key: 'demos', label: 'Démos' },
  { key: 'kickoffsWon', label: 'Kickoffs gagnés' },
  { key: 'score', label: 'Score' },
];

function totals(games: readonly KickoffGameReplay[], side: KickoffSide): KickoffGameStats {
  return games.reduce<KickoffGameStats>(
    (sum, game) => {
      const stats = game.stats[side];
      return {
        goals: sum.goals + stats.goals,
        shots: sum.shots + stats.shots,
        saves: sum.saves + stats.saves,
        demos: sum.demos + stats.demos,
        kickoffsWon: sum.kickoffsWon + stats.kickoffsWon,
        score: sum.score + stats.score,
      };
    },
    { goals: 0, shots: 0, saves: 0, demos: 0, kickoffsWon: 0, score: 0 },
  );
}

function StatsSheet({ title, a, b, players }: { title: string; a: KickoffGameStats; b: KickoffGameStats; players: Record<KickoffSide, KickoffEntrantView> }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3" data-testid="kickoff-stats">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">{title}</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-white/50">
            <th className="w-1/3 text-left font-semibold">{players.a.name}</th>
            <th />
            <th className="w-1/3 text-right font-semibold">{players.b.name}</th>
          </tr>
        </thead>
        <tbody>
          {STAT_ROWS.map(row => (
            <tr key={row.key} className="border-t border-white/5">
              <td className={`py-1 font-bold tabular-nums ${a[row.key] > b[row.key] ? 'text-white' : 'text-white/60'}`}>{a[row.key]}</td>
              <td className="py-1 text-center text-xs text-white/50">{row.label}</td>
              <td className={`py-1 text-right font-bold tabular-nums ${b[row.key] > a[row.key] ? 'text-white' : 'text-white/60'}`}>{b[row.key]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function wonGames(games: readonly KickoffGameReplay[]): [number, number] {
  return games.reduce<[number, number]>((wins, game) => (game.score[0] > game.score[1] ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]), [0, 0]);
}

interface MatchContentProps {
  session: Session;
  editionId: string;
  detail: KickoffMatchDetail;
  roundName: string;
  alreadyRevealed: boolean;
  onRevealed: () => void;
}

function MatchContent({ session, editionId, detail, roundName, alreadyRevealed, onRevealed }: MatchContentProps) {
  const players = useMemo(() => ({ a: detail.a, b: detail.b }), [detail]);
  const [current, setCurrent] = useState(0);
  const [watched, setWatched] = useState<number>(alreadyRevealed ? detail.games.length : 0);
  const [gameOver, setGameOver] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const [concluded, setConcluded] = useState(alreadyRevealed);

  const conclude = useCallback(async () => {
    setConcluded(true);
    setWatched(detail.games.length);
    if (alreadyRevealed) return;
    await revealKickoff(session, { matchId: detail.match.id, editionId }).catch(() => undefined);
    onRevealed();
  }, [alreadyRevealed, detail, editionId, onRevealed, session]);

  const finishGame = useCallback(() => {
    setGameOver(true);
    setWatched(count => Math.max(count, current + 1));
    if (current === detail.games.length - 1) void conclude();
  }, [conclude, current, detail.games.length]);

  const playGame = (index: number) => {
    setCurrent(index);
    setGameOver(false);
  };

  const seen = detail.games.slice(0, watched);
  const wins = wonGames(seen);
  const game = detail.games[current];
  const winner = concluded ? (wins[0] > wins[1] ? detail.a : detail.b) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 pr-8">
        <span className="text-xs font-semibold uppercase tracking-wider text-white/45">
          {roundName} · BO{detail.match.bestOf}
        </span>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <Contender player={detail.a} align="left" />
          <span className="text-3xl font-black tabular-nums" data-testid="kickoff-series">
            {wins[0]} – {wins[1]}
          </span>
          <Contender player={detail.b} align="right" />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {detail.games.slice(0, Math.max(watched, current + 1)).map(item => (
          <button
            key={item.index}
            type="button"
            onClick={() => playGame(item.index)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${item.index === current ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-white/60 hover:text-white'}`}
          >
            Manche {item.index + 1}
            {item.index < watched && ` · ${item.score[0]}–${item.score[1]}${item.overtime ? ' (P)' : ''}`}
          </button>
        ))}
      </div>

      {winner && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300/30 bg-amber-300/10 px-4 py-3" data-testid="kickoff-winner">
          <Trophy size={20} className="text-amber-300" />
          <p className="font-bold">
            {winner.isBot ? '🤖 ' : ''}
            {winner.name} remporte le match {Math.max(...wins)}–{Math.min(...wins)}
          </p>
        </div>
      )}

      <ReplayPlayer key={game.index} replay={game} players={players} speed={speed} onSpeed={setSpeed} onFinished={finishGame} />

      <div className="flex flex-wrap items-center gap-2">
        {gameOver && current < detail.games.length - 1 && (
          <button
            type="button"
            onClick={() => playGame(current + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-4 py-2 text-sm font-bold text-slate-950"
          >
            <SkipForward size={15} /> Manche suivante
          </button>
        )}
        {!concluded && (
          <button
            type="button"
            onClick={() => void conclude()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-white/70 transition hover:bg-white/5 hover:text-white"
          >
            <Eye size={14} /> Révéler le résultat
          </button>
        )}
      </div>

      {gameOver && <StatsSheet title={`Fiche stats · Manche ${current + 1}`} a={game.stats.a} b={game.stats.b} players={players} />}
      {concluded && <StatsSheet title="Fiche stats · Match complet" a={totals(detail.games, 'a')} b={totals(detail.games, 'b')} players={players} />}
    </div>
  );
}

function Contender({ player, align }: { player: KickoffEntrantView; align: 'left' | 'right' }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col gap-1 ${align === 'right' ? 'items-end text-right' : 'items-start'}`}>
      <CarSprite car={player.car} size={52} className={align === 'right' ? '-scale-x-100' : ''} />
      <span className="max-w-full truncate font-bold">
        {player.isBot ? '🤖 ' : ''}
        {player.name}
        {player.isMe && <span className="ml-1 text-xs text-glow-cyan">(toi)</span>}
      </span>
    </div>
  );
}

export interface MatchViewerProps {
  session: Session;
  editionId: string;
  matchId: string;
  roundName: string;
  revealed: boolean;
  onClose: () => void;
  onRevealed: () => void;
}

export function MatchViewer({ session, editionId, matchId, roundName, revealed, onClose, onRevealed }: MatchViewerProps) {
  const load = useCallback(() => fetchKickoffMatch(session, matchId, editionId), [session, matchId, editionId]);
  const { resource, reload } = useResource(load);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-sm [scrollbar-gutter:stable] sm:p-6" role="dialog" aria-modal="true" aria-label="Replay du match">
      <div className="relative w-full max-w-3xl rounded-3xl border border-white/10 bg-night-900 p-4 shadow-2xl shadow-black/60 sm:p-5">
        <button type="button" onClick={onClose} aria-label="Fermer le replay" className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white">
          <X size={18} />
        </button>
        {resource.status === 'loading' && <Skeleton className="h-96" />}
        {resource.status === 'error' && <LoadFailure onRetry={reload} />}
        {resource.status === 'ready' && <MatchContent session={session} editionId={editionId} detail={resource.data} roundName={roundName} alreadyRevealed={revealed} onRevealed={onRevealed} />}
      </div>
    </div>
  );
}
