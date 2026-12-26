import { Box, Camera, FastForward, Pause, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playbackRate } from '../../../../../../src/features/arena/modules/rocket-league/engine/motion';
import type { KickoffEvent, KickoffGameReplay, KickoffSide } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { PilotView } from './pilot';
import { WORLD_HEIGHT, WORLD_WIDTH } from './replay-draw';
import { clockLabel, eventsUntil, GAME_SECONDS_PER_SECOND, prepareReplay, scoreAt } from './replay-model';
import { createCanvasRenderer } from './stage/canvas-2d';
import { CAMERA_LABELS, CAMERA_MODES, type CameraMode, type ReplayRenderer, type StageView } from './stage/renderer';
import { supportsWebGL } from './stage/webgl';
import { deviceQuality, rememberSlowDevice } from './stage-alpine/device-quality';
import type { AlpineQuality } from './stage-alpine/quality';
import { REPLAY_SPEEDS as SPEEDS, type ReplaySpeed } from '../module';

type RenderMode = '3d' | '2d';

const FEED_SIZE = 5;
const LIVE_SECONDS = 4;
const MODE_KEY = 'kickoff:replay-view';

interface Progress {
  second: number;
  events: number;
  slow: boolean;
}

function storedMode(): RenderMode {
  if (!supportsWebGL()) return '2d';
  try {
    return localStorage.getItem(MODE_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
}

function rememberMode(mode: RenderMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    return;
  }
}

const pill = (active: boolean) =>
  `rounded-lg px-2.5 py-1 text-xs font-bold transition ${active ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'}`;

export function ReplayPlayer({
  replay,
  players,
  speed,
  onSpeed,
  onFinished,
}: {
  replay: KickoffGameReplay;
  players: Record<KickoffSide, PilotView>;
  speed: ReplaySpeed;
  onSpeed: (speed: ReplaySpeed) => void;
  onFinished: () => void;
}) {
  const prepared = useMemo(() => prepareReplay(replay), [replay]);
  const stageRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ReplayRenderer | null>(null);
  const timeRef = useRef(0);
  const speedRef = useRef(speed);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  const [mode, setMode] = useState<RenderMode>(storedMode);
  const [unavailable, setUnavailable] = useState(() => !supportsWebGL());
  const [loading, setLoading] = useState(false);
  const [quality, setQuality] = useState<AlpineQuality>(deviceQuality);
  const [camera, setCamera] = useState<CameraMode>('broadcast');
  const [focus, setFocus] = useState<KickoffSide>(players.b.isMe && !players.a.isMe ? 'b' : 'a');
  const viewRef = useRef<StageView>({ camera, focus });
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState<Progress>({ second: 0, events: 0, slow: false });

  speedRef.current = speed;
  onFinishedRef.current = onFinished;
  viewRef.current = { camera, focus };

  useEffect(() => {
    timeRef.current = 0;
    finishedRef.current = false;
    setPlaying(true);
    setProgress({ second: 0, events: 0, slow: false });
  }, [replay]);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;
    let disposed = false;
    let current: ReplayRenderer | null = null;
    const input = { container, prepared, players, view: () => viewRef.current };
    const fallback = () => {
      if (disposed) return;
      setUnavailable(true);
      setMode('2d');
    };
    if (mode === '2d') {
      current = createCanvasRenderer(input);
      rendererRef.current = current;
    } else {
      setLoading(true);
      const slowDown = () => {
        if (disposed) return;
        rememberSlowDevice();
        setQuality('eco');
      };
      import('./stage-alpine/alpine-stage')
        .then(module => {
          if (disposed) return;
          current = module.createAlpineStage({ ...input, quality, onLost: fallback, onSlow: slowDown });
          rendererRef.current = current;
        })
        .catch(fallback)
        .finally(() => !disposed && setLoading(false));
    }
    return () => {
      disposed = true;
      rendererRef.current = null;
      current?.dispose();
    };
  }, [mode, quality, prepared, players]);

  useEffect(() => {
    let last = performance.now();
    let handle = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(0.1, (now - last) / 1000);
      last = now;
      const rate = playbackRate(prepared, timeRef.current);
      if (playing && !finishedRef.current) {
        timeRef.current = Math.min(replay.duration, timeRef.current + elapsed * GAME_SECONDS_PER_SECOND * speedRef.current * rate);
      }
      const t = timeRef.current;
      try {
        rendererRef.current?.render(t, elapsed);
      } catch {
        setUnavailable(true);
        setMode('2d');
      }
      const next = { second: Math.floor(t), events: eventsUntil(replay.events, t).length, slow: rate < 0.9 };
      setProgress(current => (current.second === next.second && current.events === next.events && current.slow === next.slow ? current : next));
      if (t >= replay.duration && !finishedRef.current) {
        finishedRef.current = true;
        setPlaying(false);
        onFinishedRef.current();
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [prepared, playing, replay]);

  const skip = () => {
    timeRef.current = replay.duration;
  };

  const switchMode = (next: RenderMode) => {
    rememberMode(next);
    setMode(next);
  };

  const t = progress.second;
  const score = scoreAt(replay.events, timeRef.current);
  const seen = replay.events.slice(0, progress.events);
  const feed: KickoffEvent[] = seen.slice(-FEED_SIZE).reverse();
  const live = seen.at(-1);
  const showLive = live && live.kind !== 'end' && timeRef.current - live.t < LIVE_SECONDS;
  const finished = timeRef.current >= replay.duration;
  const chaseCam = mode === '3d' && camera !== 'broadcast';

  return (
    <div className="flex flex-col gap-3" data-testid="kickoff-replay">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/40 px-3 py-2">
        <PlayerTag player={players.a} align="left" />
        <div className="flex flex-col items-center">
          <span className="text-2xl font-black tabular-nums" data-testid="kickoff-scoreboard">
            {score[0]} <span className="text-white/35">–</span> {score[1]}
          </span>
          <span className={`text-xs font-semibold tabular-nums ${replay.overtime && t > replay.regulation ? 'text-amber-300' : 'text-white/55'}`}>{clockLabel(timeRef.current, replay)}</span>
        </div>
        <PlayerTag player={players.b} align="right" />
      </div>

      <div
        className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#070b18] ${mode === '3d' ? 'aspect-[4/3] sm:aspect-video' : ''}`}
        style={mode === '2d' ? { aspectRatio: `${WORLD_WIDTH} / ${WORLD_HEIGHT}` } : undefined}
        data-testid="kickoff-stage"
        data-renderer={mode}
        data-camera={mode === '3d' ? camera : undefined}
        data-quality={mode === '3d' ? quality : undefined}
        data-slowmo={progress.slow ? 'on' : 'off'}
      >
        <div ref={stageRef} key={`${mode}:${quality}`} className="absolute inset-0" />
        {loading && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/55">Chargement de l’arène 3D…</p>}
        {progress.slow && mode === '3d' && <span className="absolute left-3 top-3 rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">Ralenti</span>}
        {showLive && (
          <p
            key={`${live.t}:${live.kind}`}
            data-testid="kickoff-caster-live"
            className={`pointer-events-none absolute inset-x-2 bottom-2 mx-auto w-fit max-w-[94%] rounded-lg bg-black/65 px-2.5 py-1 text-center text-[11px] leading-snug backdrop-blur-sm animate-fade-in sm:bottom-3 sm:text-sm ${live.kind === 'goal' ? 'font-black text-white' : 'text-white/85'}`}
          >
            🎙️ {live.text}
          </p>
        )}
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
            <button key={option} type="button" onClick={() => onSpeed(option)} aria-pressed={option === speed} className={`${pill(option === speed)} tabular-nums`}>
              ×{option}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Affichage">
          <button
            type="button"
            onClick={() => switchMode('3d')}
            aria-pressed={mode === '3d'}
            disabled={unavailable}
            title={unavailable ? 'WebGL indisponible sur cet appareil' : undefined}
            className={`${pill(mode === '3d')} inline-flex items-center gap-1 disabled:opacity-40`}
          >
            <Box size={12} /> 3D
          </button>
          <button type="button" onClick={() => switchMode('2d')} aria-pressed={mode === '2d'} className={`${pill(mode === '2d')} inline-flex items-center gap-1`}>
            <Square size={12} /> 2D
          </button>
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

      {mode === '3d' && (
        <div className="flex flex-wrap items-center gap-2" data-testid="kickoff-cameras">
          <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Caméra">
            {CAMERA_MODES.map(option => (
              <button key={option} type="button" onClick={() => setCamera(option)} aria-pressed={option === camera} className={`${pill(option === camera)} inline-flex items-center gap-1`}>
                {option === camera && <Camera size={12} />} {CAMERA_LABELS[option]}
              </button>
            ))}
          </div>
          {chaseCam && (
            <div className="inline-flex min-w-0 rounded-xl border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Suivre">
              {(['a', 'b'] as const).map(side => (
                <button key={side} type="button" onClick={() => setFocus(side)} aria-pressed={focus === side} className={`${pill(focus === side)} max-w-[9rem] truncate`}>
                  {players[side].name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {unavailable && <p className="text-xs text-white/45">Vue 3D indisponible sur cet appareil : le replay passe en vue 2D.</p>}

      <ol className="flex flex-col gap-1.5" aria-label="Commentaires" data-testid="kickoff-caster">
        {feed.map(event => (
          <li key={`${event.t}:${event.kind}:${event.text}`} className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-1.5 text-sm animate-fade-in">
            <span className="shrink-0 pt-0.5 text-[11px] font-semibold tabular-nums text-white/40">{clockLabel(event.t, replay)}</span>
            <span className={event.kind === 'goal' ? 'font-bold text-white' : 'text-white/80'}>{event.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PlayerTag({ player, align }: { player: PilotView; align: 'left' | 'right' }) {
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
