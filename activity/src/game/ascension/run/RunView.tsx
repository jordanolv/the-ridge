import { Pause } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AscensionFinishResult } from '../../../../../src/features/ascension/ascension.types';
import type { AscensionCharacter } from '../../../../../src/features/ascension/characters';
import type { ClimbEvent } from '../../../../../src/features/ascension/game/climber';
import { STEP_SECONDS } from '../../../../../src/features/ascension/game/constants';
import type { AscensionCourse } from '../../../../../src/features/ascension/game/courses';
import { InputRecorder } from '../../../../../src/features/ascension/game/input-log';
import { levelFor, zoneAt } from '../../../../../src/features/ascension/game/level';
import { stepsToMs } from '../../../../../src/features/ascension/game/run-time';
import { windAt } from '../../../../../src/features/ascension/game/wind';
import { createWorld, gustAccel, rankedMs, stepWorld, type World } from '../../../../../src/features/ascension/game/world';
import { finishAscensionRun, startAscensionRun } from '../../../lib/ascension-api';
import type { GuardLeave } from '../../../lib/leave-guard';
import type { Session } from '../../../lib/session';
import { gameAudio } from '../audio';
import { Controls } from '../controls';
import { litTargets } from '../render/key-badges';
import { AscensionRenderer } from '../render/renderer';
import type { GameOptions } from '../settings';
import { useKeyLabels } from '../use-key-labels';
import { usesTouch } from '../settings';
import { TouchControls } from '../TouchControls';
import { loadAutoplayScript, type AutoplayScript } from './autoplay';
import { hintFor } from './hints';
import { Hud, useHudWriter } from './Hud';
import { LeaveConfirm } from './LeaveConfirm';
import { PauseMenu } from './PauseMenu';
import { ResultPanel } from './ResultPanel';
import { withRetries } from './retry';
import { StartFailure } from './StartFailure';
import { Tutorial } from './Tutorial';

type Phase = 'tutorial' | 'starting' | 'start-error' | 'countdown' | 'playing' | 'paused' | 'summit' | 'submitting' | 'result' | 'error';

const RUN_IN_PROGRESS: readonly Phase[] = ['countdown', 'playing', 'paused', 'summit', 'submitting'];

const COUNTDOWN_STEP_MS = 700;
const MAX_STEPS_PER_FRAME = 24;
const MAX_PIXEL_RATIO = 2;

export interface Autoplay {
  speed: number;
}

interface RunViewProps {
  session: Session;
  course: AscensionCourse;
  character: AscensionCharacter;
  avatar: HTMLImageElement | null;
  options: GameOptions;
  onOptions: (patch: Partial<GameOptions>) => void;
  autoplay: Autoplay | null;
  packShow: string | null;
  guardLeave: GuardLeave;
  onMenu: () => void;
  onLeaderboard: () => void;
  onRecorded: () => void;
}

export function RunView({ session, course, character, avatar, options, onOptions, autoplay, packShow, guardLeave, onMenu, onLeaderboard, onRecorded }: RunViewProps) {
  const level = useMemo(() => levelFor(course), [course]);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controls = useMemo(() => new Controls(), []);
  const [briefed, setBriefed] = useState(() => options.tutorialSeen || autoplay !== null);
  const initialPhase: Phase = briefed ? 'starting' : 'tutorial';
  const [phase, setPhaseState] = useState<Phase>(initialPhase);
  const phaseRef = useRef<Phase>(initialPhase);
  const [count, setCount] = useState(3);
  const [result, setResult] = useState<AscensionFinishResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const runIdRef = useRef<string | null>(null);
  const worldRef = useRef<World>(createWorld(level));
  const recorderRef = useRef(new InputRecorder());
  const finishedSteps = useRef(0);
  const scriptRef = useRef<AutoplayScript | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const hud = useHudWriter();
  const touch = usesTouch(options.touch);
  const showReach = useRef(options.showReach);
  showReach.current = options.showReach;
  const { labels, learn } = useKeyLabels(options.keyboard);
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const focus = useCallback(() => {
    window.focus();
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    controls.release();
    setPhase('paused');
  }, [controls, setPhase]);

  const resume = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    gameAudio.unlock();
    setPhase('playing');
    focus();
  }, [focus, setPhase]);

  const finishTutorial = useCallback(() => {
    onOptions({ tutorialSeen: true });
    setBriefed(true);
  }, [onOptions]);

  useEffect(() => {
    if (!briefed) return;
    let cancelled = false;
    let timer: number | null = null;
    worldRef.current = createWorld(level);
    recorderRef.current = new InputRecorder();
    setResult(null);
    setPhase('starting');
    Promise.all([startAscensionRun(session, course.id), autoplay ? loadAutoplayScript(level) : null])
      .then(([run, script]) => {
        if (cancelled) return;
        runIdRef.current = run.runId;
        scriptRef.current = script;
        setPhase('countdown');
        setCount(3);
        gameAudio.play('countdown');
        let remaining = 3;
        timer = window.setInterval(() => {
          remaining--;
          setCount(remaining);
          if (remaining > 0) {
            gameAudio.play('countdown');
            return;
          }
          window.clearInterval(timer!);
          timer = null;
          gameAudio.play('go');
          setPhase('playing');
          focus();
        }, COUNTDOWN_STEP_MS);
      })
      .catch(() => !cancelled && setPhase('start-error'));
    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
    };
  }, [attempt, autoplay, briefed, course.id, focus, level, session, setPhase]);

  useEffect(() => controls.bindKeyboard(() => (phaseRef.current === 'paused' ? resume() : pause()), () => phaseRef.current === 'playing', learn), [controls, learn, pause, resume]);

  useEffect(() => {
    const onHidden = () => document.hidden && pause();
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [pause]);

  const submit = useCallback(async () => {
    const runId = runIdRef.current;
    if (!runId) return;
    setPhase('submitting');
    try {
      const run = { inputs: recorderRef.current.encode(), timeMs: rankedMs(worldRef.current) };
      const outcome = await withRetries(() => finishAscensionRun(session, course.id, runId, run));
      setResult(outcome);
      setPhase('result');
      if (outcome.ok) onRecorded();
    } catch {
      setPhase('error');
    }
  }, [course.id, onRecorded, session, setPhase]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const renderer = new AscensionRenderer(level, character.look, ctx);
    renderer.avatar = avatar;
    let frame = 0;
    let last = performance.now();
    let accumulator = 0;
    let lastZone = '';
    let lastKeys = '';
    let summitAt = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      renderer.resize(rect.width, rect.height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const handle = (events: ClimbEvent[], world: World) => {
      if (events.length === 0) return;
      renderer.react(events, world.climber);
      for (const event of events) {
        gameAudio.play(event);
        hud.event(event, world);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const world = worldRef.current;
      const script = scriptRef.current;
      if (phaseRef.current === 'playing') {
        accumulator += dt * (script ? (autoplay?.speed ?? 1) : 1);
        let budget = script ? MAX_STEPS_PER_FRAME * Math.max(1, autoplay?.speed ?? 1) : MAX_STEPS_PER_FRAME;
        while (accumulator >= STEP_SECONDS && budget-- > 0 && !world.reachedSummit) {
          accumulator -= STEP_SECONDS;
          const input = script ? script() : controls.read();
          recorderRef.current.record(input);
          stepWorld(world, input);
          handle(world.events.splice(0), world);
        }
        if (budget <= 0) accumulator = 0;
        if (world.reachedSummit) {
          finishedSteps.current = world.steps;
          summitAt = now;
          setPhase('summit');
        }
      } else if (phaseRef.current === 'summit' && now - summitAt > 1600) {
        void submit();
      }

      const wind = windAt(level, world.steps);
      const windy = world.climber.y >= level.windFrom;
      renderer.render({ climber: world.climber, time: now / 1000, gust: gustAccel(world) === 0 ? 0 : wind.gust, warning: windy ? wind.warning : 0, showReach: showReach.current && !script, labels: labelsRef.current }, dt);
      gameAudio.setWind(windy ? 0.35 + Math.abs(wind.gust) * 0.65 : world.climber.y / level.height);

      const zone = zoneAt(level, world.climber.y);
      if (zone.id !== lastZone) {
        lastZone = zone.id;
        containerRef.current?.setAttribute('data-zone', zone.id);
      }
      const keys = world.climber.mode === 'hang' || world.climber.mode === 'stand' ? litTargets(level, world.climber).targets.map(target => target.key).join(' ') : '';
      if (keys !== lastKeys) {
        lastKeys = keys;
        containerRef.current?.setAttribute('data-keys', keys);
      }
      hud.update(world, { warning: windy ? wind.warning : 0, gust: windy ? wind.gust : 0, hint: hintFor(level, world.climber), steps: world.steps, zone, course, touch });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      gameAudio.setWind(0);
    };
  }, [attempt, autoplay, avatar, character.look, controls, course, hud, level, setPhase, submit, touch]);

  useEffect(() => {
    if (packShow) pause();
  }, [packShow, pause]);

  const inProgress = RUN_IN_PROGRESS.includes(phase);
  useEffect(() => {
    if (!inProgress) return;
    return guardLeave(leave => {
      pause();
      setPendingLeave(() => leave);
    });
  }, [guardLeave, inProgress, pause]);

  useEffect(() => {
    if (pendingLeave && phase === 'playing') pause();
  }, [pendingLeave, phase, pause]);

  const restart = () => {
    controls.release();
    setAttempt(n => n + 1);
  };

  return (
    <div ref={containerRef} tabIndex={-1} data-testid="ascension-run" data-phase={phase} className="fixed inset-0 select-none overflow-hidden bg-night-950 outline-none" onPointerDown={() => gameAudio.unlock()}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <Hud refs={hud.refs} character={character} avatar={avatar} course={course} level={level} touch={touch} />
      {phase === 'playing' && (
        <button aria-label="Pause" onClick={pause} className="top-below-overlay-3 absolute right-3 z-20 grid size-10 place-items-center rounded-full border border-white/15 bg-night-950/60 text-white/80 backdrop-blur transition hover:bg-white/10">
          <Pause size={18} />
        </button>
      )}
      {touch && phase === 'playing' && <TouchControls presses={controls.presses} labels={labels} />}
      {phase === 'tutorial' && <Tutorial labels={labels} touch={touch} onDone={finishTutorial} />}
      {phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span key={count} className="animate-rise text-8xl font-black text-white drop-shadow-[0_4px_24px_rgba(103,232,249,0.6)]">{count > 0 ? count : 'Grimpe !'}</span>
        </div>
      )}
      {phase === 'start-error' && <StartFailure onRetry={restart} onMenu={onMenu} />}
      {phase === 'starting' && <p className="absolute inset-x-0 top-1/2 text-center text-sm font-semibold text-white/70">Préparation de la cordée…</p>}
      {phase === 'paused' && <PauseMenu onResume={resume} onRestart={restart} onQuit={onMenu} />}
      {(phase === 'submitting' || phase === 'result' || phase === 'error') && (
        <ResultPanel
          phase={phase}
          result={result}
          course={course}
          climber={worldRef.current.climber}
          rawMs={stepsToMs(finishedSteps.current)}
          onRetry={restart}
          onResend={() => void submit()}
          onLeaderboard={onLeaderboard}
          onMenu={onMenu}
        />
      )}
      {pendingLeave && <LeaveConfirm onStay={() => setPendingLeave(null)} onLeave={pendingLeave} />}
    </div>
  );
}
