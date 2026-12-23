import { FastForward, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KickoffEntrantView, KickoffEvent, KickoffGameReplay, KickoffSide } from '../../../../src/features/kickoff/kickoff.types';
import { drawReplay, WORLD_HEIGHT, WORLD_WIDTH } from './replay-draw';
import { clockLabel, eventsUntil, GAME_SECONDS_PER_SECOND, prepareReplay, scoreAt } from './replay-model';

export const SPEEDS = [1, 2, 4] as const;
export type ReplaySpeed = (typeof SPEEDS)[number];

const FEED_SIZE = 5;

interface Progress {
  second: number;
  events: number;
}

export function ReplayPlayer({
  replay,
  players,
  speed,
  onSpeed,
  onFinished,
}: {
  replay: KickoffGameReplay;
  players: Record<KickoffSide, KickoffEntrantView>;
  speed: ReplaySpeed;
  onSpeed: (speed: ReplaySpeed) => void;
  onFinished: () => void;
}) {
  const prepared = useMemo(() => prepareReplay(replay), [replay]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef(0);
  const speedRef = useRef(speed);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState<Progress>({ second: 0, events: 0 });

  speedRef.current = speed;
  onFinishedRef.current = onFinished;

  useEffect(() => {
    timeRef.current = 0;
    finishedRef.current = false;
    setPlaying(true);
    setProgress({ second: 0, events: 0 });
  }, [replay]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let scale = 1;
    let width = 0;
    const resize = () => {
      if (frame.clientWidth === width) return;
      width = frame.clientWidth;
      const ratio = window.devicePixelRatio || 1;
      scale = (width / WORLD_WIDTH) * ratio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round((width * WORLD_HEIGHT * ratio) / WORLD_WIDTH);
      canvas.style.height = `${(width * WORLD_HEIGHT) / WORLD_WIDTH}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(frame);

    let last = performance.now();
    let handle = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playing && !finishedRef.current) {
        timeRef.current = Math.min(replay.duration, timeRef.current + elapsed * GAME_SECONDS_PER_SECOND * speedRef.current);
      }
      const t = timeRef.current;
      drawReplay({ ctx, scale, prepared, players }, t);
      const next = { second: Math.floor(t), events: eventsUntil(replay.events, t).length };
      setProgress(current => (current.second === next.second && current.events === next.events ? current : next));
      if (t >= replay.duration && !finishedRef.current) {
        finishedRef.current = true;
        setPlaying(false);
        onFinishedRef.current();
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      observer.disconnect();
    };
  }, [prepared, players, playing, replay]);

  const skip = () => {
    timeRef.current = replay.duration;
  };

  const t = progress.second;
  const score = scoreAt(replay.events, timeRef.current);
  const feed: KickoffEvent[] = replay.events.slice(0, progress.events).slice(-FEED_SIZE).reverse();
  const finished = timeRef.current >= replay.duration;

  return (
    <div className="flex flex-col gap-3" data-testid="kickoff-replay">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/40 px-3 py-2">
        <PlayerTag player={players.a} align="left" />
        <div className="flex flex-col items-center">
          <span className="text-2xl font-black tabular-nums" data-testid="kickoff-scoreboard">
            {score[0]} <span className="text-white/35">–</span> {score[1]}
          </span>
          <span className={`text-xs font-semibold tabular-nums ${t > replay.regulation ? 'text-amber-300' : 'text-white/55'}`}>{clockLabel(timeRef.current, replay.regulation)}</span>
        </div>
        <PlayerTag player={players.b} align="right" />
      </div>

      <div ref={frameRef} className="overflow-hidden rounded-2xl border border-white/10">
        <canvas ref={canvasRef} className="block w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying(value => !value)}
          disabled={finished}
          aria-label={playing ? 'Pause' : 'Lecture'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-white transition hover:bg-white/12 disabled:opacity-40"
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
          {SPEEDS.map(option => (
            <button
              key={option}
              type="button"
              onClick={() => onSpeed(option)}
              aria-pressed={option === speed}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition ${option === speed ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'}`}
            >
              ×{option}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={skip}
          disabled={finished}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/75 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <FastForward size={14} /> Passer la manche
        </button>
      </div>

      <ol className="flex flex-col gap-1.5" aria-label="Commentaires" data-testid="kickoff-caster">
        {feed.map(event => (
          <li key={`${event.t}:${event.kind}:${event.text}`} className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-1.5 text-sm animate-fade-in">
            <span className="shrink-0 pt-0.5 text-[11px] font-semibold tabular-nums text-white/40">{clockLabel(event.t, replay.regulation)}</span>
            <span className={event.kind === 'goal' ? 'font-bold text-white' : 'text-white/80'}>{event.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PlayerTag({ player, align }: { player: KickoffEntrantView; align: 'left' | 'right' }) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: player.car.primary, boxShadow: `0 0 10px ${player.car.primary}` }} />
      <span className="truncate text-sm font-bold">
        {player.isBot ? '🤖 ' : ''}
        {player.name}
      </span>
    </div>
  );
}
