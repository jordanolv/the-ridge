import { useEffect, useRef, useState } from 'react';
import type { AscensionLeaderboard, AscensionLeaderboardEntry } from '../../../../../src/features/ascension/ascension.types';
import { leaderboardCharacter } from '../../../../../src/features/ascension/characters';
import { COURSES } from '../../../../../src/features/ascension/game/courses';
import { formatRunTime } from '../../../../../src/features/ascension/game/run-time';
import { BUST_SIZE, drawClimberBust } from '../../../../../src/shared/ascension/climber-bust';
import { avatarUrl } from '../../../lib/api';
import { fetchAscensionLeaderboard } from '../../../lib/ascension-api';
import type { Session } from '../../../lib/session';
import { DIFFICULTY_LABEL, ScreenFrame } from './ui';

const MEDALS = ['#f2c94c', '#cfd6e4', '#d08a4c'];

function Row({ entry, mine }: { entry: AscensionLeaderboardEntry; mine: boolean }) {
  const character = leaderboardCharacter(entry.characterId);
  const bust = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = bust.current?.getContext('2d');
    if (ctx) drawClimberBust(ctx, character.look);
  }, [character]);

  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mine ? 'border border-glow-cyan/50 bg-glow-cyan/10' : 'bg-white/[0.03]'}`}>
      <span className="w-8 text-center text-lg font-black tabular-nums" style={{ color: MEDALS[entry.rank - 1] ?? 'rgba(255,255,255,0.7)' }}>
        {entry.rank}
      </span>
      <span className="relative h-9 w-12 shrink-0">
        <img src={avatarUrl(entry.userId)} alt="" className="size-9 rounded-full bg-night-800 object-cover" onError={e => (e.currentTarget.style.visibility = 'hidden')} />
        <canvas ref={bust} width={BUST_SIZE} height={BUST_SIZE} aria-hidden="true" style={{ width: 28, height: 28 }} className="absolute -bottom-1 right-0 rounded-lg bg-night-950" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{entry.displayName}</span>
        <span className="block text-xs text-white/50">{character.name}</span>
      </span>
      <span className="font-mono text-lg font-black tabular-nums">{formatRunTime(entry.bestMs)}</span>
    </li>
  );
}

export function LeaderboardScreen({ session, initialCourse, onBack }: { session: Session; initialCourse: string; onBack: () => void }) {
  const [courseId, setCourseId] = useState(initialCourse);
  const [board, setBoard] = useState<AscensionLeaderboard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBoard(null);
    setFailed(false);
    fetchAscensionLeaderboard(session, courseId).then(
      next => !cancelled && setBoard(next),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [courseId, session]);

  const meListed = board?.me && board.top.some(entry => entry.userId === board.me!.userId);

  return (
    <ScreenFrame title="Classement" onBack={onBack} testId="ascension-leaderboard">
      <div className="flex flex-wrap gap-2">
        {COURSES.map(course => (
          <button
            key={course.id}
            onClick={() => setCourseId(course.id)}
            aria-pressed={course.id === courseId}
            className={`rounded-full border px-4 py-1.5 text-sm font-bold transition ${course.id === courseId ? 'border-glow-cyan bg-glow-cyan/15 text-white' : 'border-white/15 bg-night-950/50 text-white/70 hover:bg-white/10'}`}
          >
            {course.name} <span className="text-xs font-semibold text-white/50">· {DIFFICULTY_LABEL[course.difficulty]}</span>
          </button>
        ))}
      </div>
      <div className="glass-blur mt-4 p-4">
        {failed && <p className="text-white/60">Classement indisponible pour le moment.</p>}
        {!board && !failed && <p className="text-white/60">Chargement…</p>}
        {board && (
          <>
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-white/55">
              Meilleurs temps · {board.players} {board.players > 1 ? 'grimpeurs classés' : 'grimpeur classé'}
            </p>
            {board.top.length === 0 ? (
              <p className="py-6 text-center text-white/60">Personne n’a encore atteint ce sommet. La première place est libre.</p>
            ) : (
              <ol className="flex flex-col gap-1.5">
                {board.top.map(entry => (
                  <Row key={entry.userId} entry={entry} mine={entry.userId === board.me?.userId} />
                ))}
              </ol>
            )}
            <div className="mt-4 border-t border-white/10 pt-3">
              {board.me ? (
                <>
                  <p className="mb-2 text-xs font-bold uppercase tracking-widest text-glow-cyan">Ton rang</p>
                  {meListed ? <p className="text-sm text-white/75">Tu es {board.me.rank}{board.me.rank === 1 ? 'er' : 'e'} sur {board.players}.</p> : <Row entry={board.me} mine />}
                </>
              ) : (
                <p className="text-sm text-white/60">Atteins le sommet pour entrer au classement.</p>
              )}
            </div>
          </>
        )}
      </div>
    </ScreenFrame>
  );
}
