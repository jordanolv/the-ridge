import { Pause, Play, RotateCcw, X } from 'lucide-react';
import * as Phaser from 'phaser';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { AscensionFinishResult, AscensionRejection, AscensionRunStart } from '../../../../src/features/ascension/ascension.types';
import { levelForSeed } from '../../../../src/features/ascension/game/level';
import { formatRunTime, RunClock } from '../../../../src/features/ascension/game/run-clock';
import { avatarUrl, finishAscensionRun, startAscensionRun } from '../../lib/api';
import { formatNumber } from '../../lib/format';
import type { Session } from '../../lib/session';
import { Controls } from './controls';
import { AscensionScene, type HazardAlert, type SceneHud } from './scene';
import { drawAvatarCanvas } from './textures';
import { TouchControls } from './TouchControls';

type Phase = 'loading' | 'countdown' | 'playing' | 'paused' | 'submitting' | 'result' | 'error';

type Failure = 'start' | 'submit';

const COUNTDOWN_STEP_MS = 650;
const MAX_PIXEL_RATIO = 2;

const REJECTIONS: Record<AscensionRejection, string> = {
  'unknown-run': 'Cette ascension a expiré ou a été relancée ailleurs. Relance une course pour être classé.',
  'invalid-time': "Le chrono reçu n'est pas valide.",
  'too-fast': 'Temps impossible : même un chamois ne monte pas aussi vite.',
  'too-slow': 'Ascension trop longue pour être classée (30 minutes maximum).',
  'clock-mismatch': 'Le chrono ne correspond pas au temps réellement écoulé.',
};

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    const timeout = window.setTimeout(() => resolve(null), 3000);
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(image);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    image.src = url;
  });
}

const prefersTouch = () => window.matchMedia('(pointer: coarse)').matches;

function alertText(alert: HazardAlert): string {
  if (!alert) return '';
  return alert.kind === 'avalanche' ? '⚠ Avalanche ! Sors du couloir rouge' : `Rafale ${alert.dir === 1 ? '→' : '←'}`;
}

interface HudRefs {
  chrono: HTMLSpanElement | null;
  altitude: HTMLSpanElement | null;
  zone: HTMLSpanElement | null;
  stamina: HTMLDivElement | null;
  alert: HTMLDivElement | null;
}

function useHud(clock: RunClock) {
  const refs = useRef<HudRefs>({ chrono: null, altitude: null, zone: null, stamina: null, alert: null });
  const last = useRef({ chrono: '', altitude: '', zone: '', stamina: '', alert: '' });

  const write = (key: keyof HudRefs, value: string, apply: (el: HTMLElement, value: string) => void) => {
    const el = refs.current[key];
    if (!el || last.current[key] === value) return;
    last.current[key] = value;
    apply(el, value);
  };
  const text = (el: HTMLElement, value: string) => (el.textContent = value);

  const update = useCallback((hud: SceneHud) => {
    write('chrono', formatRunTime(clock.elapsed()), text);
    write('altitude', `${formatNumber(hud.altitude)} / ${formatNumber(hud.summitAltitude)} m`, text);
    write('zone', hud.zone, text);
    write('stamina', `${Math.round(hud.stamina * 100)}|${hud.exhausted}`, el => {
      el.style.width = `${hud.stamina * 100}%`;
      el.style.backgroundColor = hud.exhausted ? '#ef4444' : hud.stamina < 0.3 ? '#f59e0b' : '#67e8f9';
    });
    write('alert', alertText(hud.alert), (el, value) => {
      el.textContent = value;
      el.style.opacity = value ? '1' : '0';
      el.style.color = hud.alert?.kind === 'avalanche' ? '#fca5a5' : '#a5f3fc';
    });
  }, []);

  return { refs, update };
}

interface AscensionGameProps {
  session: Session;
  me: ActivityUser;
  onExit: () => void;
  onRecorded: () => void;
}

export default function AscensionGame({ session, me, onExit, onRecorded }: AscensionGameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const controls = useMemo(() => new Controls(), []);
  const clock = useMemo(() => new RunClock(() => performance.now()), []);
  const sceneRef = useRef<AscensionScene | null>(null);
  const runRef = useRef<AscensionRunStart | null>(null);
  const clockStarted = useRef(false);
  const countdownTimer = useRef<number | null>(null);
  const [phase, setPhaseState] = useState<Phase>('loading');
  const phaseRef = useRef<Phase>('loading');
  const [count, setCount] = useState(3);
  const [result, setResult] = useState<AscensionFinishResult | null>(null);
  const [touch, setTouch] = useState(prefersTouch);
  const [failure, setFailure] = useState<Failure>('start');
  const pendingTime = useRef<number | null>(null);
  const hud = useHud(clock);

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const focus = useCallback(() => {
    window.focus();
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const stopCountdown = () => {
    if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    countdownTimer.current = null;
  };

  const beginCountdown = useCallback(() => {
    stopCountdown();
    clock.reset();
    clockStarted.current = false;
    setCount(3);
    setPhase('countdown');
    let remaining = 3;
    countdownTimer.current = window.setInterval(() => {
      remaining--;
      setCount(remaining);
      if (remaining > 0) return;
      stopCountdown();
      clock.start();
      clockStarted.current = true;
      sceneRef.current?.setRunning(true);
      setPhase('playing');
    }, COUNTDOWN_STEP_MS);
  }, [clock, setPhase]);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'playing' && phaseRef.current !== 'countdown') return;
    stopCountdown();
    clock.pause();
    sceneRef.current?.setRunning(false);
    controls.release();
    setPhase('paused');
  }, [clock, controls, setPhase]);

  const resume = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    focus();
    if (!clockStarted.current) return beginCountdown();
    clock.resume();
    sceneRef.current?.setRunning(true);
    setPhase('playing');
  }, [beginCountdown, clock, focus, setPhase]);

  const restart = useCallback(async () => {
    stopCountdown();
    sceneRef.current?.setRunning(false);
    controls.release();
    setResult(null);
    setPhase('loading');
    try {
      runRef.current = await startAscensionRun(session);
      sceneRef.current?.reset();
      focus();
      beginCountdown();
    } catch (error) {
      console.error(error);
      setFailure('start');
      setPhase('error');
    }
  }, [beginCountdown, controls, focus, session, setPhase]);

  const submit = useCallback(
    async (timeMs: number) => {
      const run = runRef.current;
      if (!run) return;
      pendingTime.current = timeMs;
      setPhase('submitting');
      try {
        const outcome = await finishAscensionRun(session, run.runId, timeMs);
        runRef.current = null;
        pendingTime.current = null;
        setResult(outcome);
        setPhase('result');
        if (outcome.ok) onRecorded();
      } catch (error) {
        console.error(error);
        setFailure('submit');
        setPhase('error');
      }
    },
    [onRecorded, session, setPhase],
  );

  const submitRef = useRef(submit);
  submitRef.current = submit;

  useEffect(() => {
    let cancelled = false;
    let game: Phaser.Game | null = null;
    let observer: ResizeObserver | null = null;
    const host = canvasHostRef.current!;

    (async () => {
      const [run, avatar] = await Promise.all([startAscensionRun(session), loadImage(avatarUrl(me.id))]);
      if (cancelled) return;
      runRef.current = run;
      const scene = new AscensionScene({
        level: levelForSeed(run.seed),
        controls,
        avatar: drawAvatarCanvas(avatar, me.displayName),
        name: me.displayName,
        onFrame: hud.update,
        onSummit: () => {
          sceneRef.current?.setRunning(false);
          void submitRef.current(clock.stop());
        },
        onReady: () => {
          if (cancelled) return;
          sceneRef.current = scene;
          focus();
          beginCountdown();
        },
      });

      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host,
        backgroundColor: '#070814',
        banner: false,
        disableContextMenu: true,
        audio: { noAudio: true },
        input: { keyboard: false, gamepad: false },
        render: { antialias: true, powerPreference: 'high-performance' },
        scale: { mode: Phaser.Scale.NONE, width: host.clientWidth * ratio, height: host.clientHeight * ratio, zoom: 1 / ratio },
        scene,
      });

      observer = new ResizeObserver(() => {
        if (!game || host.clientWidth === 0 || host.clientHeight === 0) return;
        game.scale.resize(host.clientWidth * ratio, host.clientHeight * ratio);
        game.scale.setZoom(1 / ratio);
      });
      observer.observe(host);
    })().catch(error => {
      console.error(error);
      if (!cancelled) setPhase('error');
    });

    return () => {
      cancelled = true;
      stopCountdown();
      observer?.disconnect();
      sceneRef.current = null;
      game?.destroy(true);
    };
  }, []);

  useEffect(() => {
    const unbind = controls.bindKeyboard(() => (phaseRef.current === 'paused' ? resume() : pause()));
    const onBlur = () => pause();
    const onVisibility = () => document.hidden && pause();
    const onTouch = () => setTouch(true);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('touchstart', onTouch, { once: true, passive: true });
    return () => {
      unbind();
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('touchstart', onTouch);
    };
  }, [controls, pause, resume]);

  const playing = phase === 'playing' || phase === 'countdown';

  return (
    <div ref={containerRef} tabIndex={-1} onPointerDown={focus} className="fixed inset-0 z-50 select-none overflow-hidden bg-night-950 outline-none" style={{ touchAction: 'none' }}>
      <div ref={canvasHostRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="glass pointer-events-auto flex min-w-36 flex-col gap-1.5 px-3 py-2">
          <span ref={el => void (hud.refs.current.chrono = el)} className="font-mono text-2xl font-black tabular-nums leading-none">
            0:00.00
          </span>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10" title="Endurance">
            <div ref={el => void (hud.refs.current.stamina = el)} className="h-full rounded-full bg-glow-cyan" style={{ width: '100%' }} />
          </div>
        </div>
        <div className="glass flex min-w-0 flex-col items-center px-3 py-1.5 text-center">
          <span ref={el => void (hud.refs.current.zone = el)} className="max-w-full truncate text-[11px] font-semibold uppercase tracking-wider text-white/60" />
          <span ref={el => void (hud.refs.current.altitude = el)} className="whitespace-nowrap font-mono text-sm font-bold tabular-nums" />
        </div>
        <button onClick={pause} aria-label="Pause" className="glass pointer-events-auto grid size-11 shrink-0 place-items-center">
          <Pause size={18} />
        </button>
      </div>

      <div
        ref={el => void (hud.refs.current.alert = el)}
        className="pointer-events-none absolute inset-x-0 top-20 text-center text-lg font-black opacity-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] transition-opacity"
      />

      {touch && playing && <TouchControls touch={controls.touch} />}

      {phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span key={count} className="animate-rise text-8xl font-black drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
            {count > 0 ? count : 'Go !'}
          </span>
        </div>
      )}

      {(phase === 'loading' || phase === 'submitting') && (
        <Overlay>
          <p className="text-white/70">{phase === 'loading' ? 'Préparation de la montagne…' : 'Envoi de ton temps…'}</p>
        </Overlay>
      )}

      {phase === 'paused' && (
        <Overlay>
          <h2 className="text-2xl font-black">Pause</h2>
          <p className="text-sm text-white/55">Le chrono est arrêté.</p>
          <div className="mt-2 flex flex-col gap-2">
            <PrimaryButton onClick={resume} icon={<Play size={16} fill="currentColor" />}>
              Reprendre
            </PrimaryButton>
            <SecondaryButton onClick={restart} icon={<RotateCcw size={16} />}>
              Recommencer
            </SecondaryButton>
            <SecondaryButton onClick={onExit} icon={<X size={16} />}>
              Quitter
            </SecondaryButton>
          </div>
        </Overlay>
      )}

      {phase === 'result' && result && (
        <Overlay>
          {result.ok ? (
            <>
              <p className="text-sm font-semibold uppercase tracking-wider text-glow-cyan">Sommet atteint !</p>
              <p className="font-mono text-5xl font-black tabular-nums">{formatRunTime(result.timeMs)}</p>
              <p className="text-white/70">
                {result.improved ? 'Nouveau record personnel !' : `Ton record : ${formatRunTime(result.bestMs)}`}
                <br />
                {result.rank === 1 ? '1er' : `${result.rank}e`} sur {formatNumber(result.players)} grimpeur{result.players > 1 ? 's' : ''}
              </p>
            </>
          ) : (
            <>
              <p className="text-lg font-black">Temps non classé</p>
              <p className="max-w-xs text-sm text-white/65">{REJECTIONS[result.reason]}</p>
            </>
          )}
          <div className="mt-2 flex flex-col gap-2">
            <PrimaryButton onClick={restart} icon={<RotateCcw size={16} />}>
              Rejouer
            </PrimaryButton>
            <SecondaryButton onClick={onExit} icon={<X size={16} />}>
              Quitter
            </SecondaryButton>
          </div>
        </Overlay>
      )}

      {phase === 'error' && (
        <Overlay>
          <p className="font-semibold">{failure === 'submit' ? "Ton temps n'a pas pu être envoyé." : 'La connexion avec le camp de base a échoué.'}</p>
          <div className="mt-2 flex flex-col gap-2">
            {failure === 'submit' && pendingTime.current !== null ? (
              <PrimaryButton onClick={() => void submit(pendingTime.current!)} icon={<RotateCcw size={16} />}>
                Renvoyer mon temps
              </PrimaryButton>
            ) : (
              sceneRef.current && (
                <PrimaryButton onClick={restart} icon={<RotateCcw size={16} />}>
                  Réessayer
                </PrimaryButton>
              )
            )}
            <SecondaryButton onClick={onExit} icon={<X size={16} />}>
              Quitter
            </SecondaryButton>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function Overlay({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-night-950/70 p-6 backdrop-blur-sm">
      <div className="glass flex flex-col items-center gap-2 px-8 py-6 text-center">{children}</div>
    </div>
  );
}

function PrimaryButton({ onClick, icon, children }: { onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex min-w-48 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-5 py-2.5 font-bold text-night-950 transition hover:brightness-110">
      {icon}
      {children}
    </button>
  );
}

function SecondaryButton({ onClick, icon, children }: { onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex min-w-48 items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-2.5 font-semibold text-white/80 transition hover:bg-white/5">
      {icon}
      {children}
    </button>
  );
}
