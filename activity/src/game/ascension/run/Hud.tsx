import { useMemo, useRef, type MutableRefObject } from 'react';
import type { AscensionCharacter } from '../../../../../src/features/ascension/characters';
import type { ClimbEvent } from '../../../../../src/features/ascension/game/climber';
import { REACH, STAMINA, STEPS_PER_SECOND } from '../../../../../src/features/ascension/game/constants';
import type { AscensionCourse } from '../../../../../src/features/ascension/game/courses';
import type { Level, Zone } from '../../../../../src/features/ascension/game/level';
import { comboTier } from '../../../../../src/features/ascension/game/pace';
import { formatRunTime, stepsToMs } from '../../../../../src/features/ascension/game/run-time';
import { metersClimbed, type World } from '../../../../../src/features/ascension/game/world';
import { formatNumber } from '../../../lib/format';
import { hintText, type Hint } from './hints';

type Slot = 'chrono' | 'bonus' | 'combo' | 'altitude' | 'zone' | 'stamina' | 'staminaWrap' | 'progress' | 'toast' | 'banner' | 'hint' | 'wind';

export type HudRefs = MutableRefObject<Partial<Record<Slot, HTMLElement | null>>>;

interface HudState {
  warning: number;
  gust: number;
  hint: Hint;
  steps: number;
  zone: Zone;
  course: AscensionCourse;
  touch: boolean;
}

const TOASTS: Partial<Record<ClimbEvent, string>> = {
  whipper: 'Chute ! La corde te retient',
  respawn: 'Retour au dernier relais',
  exhausted: 'À bout de souffle, tu lâches',
};

const TOAST_MS = 1800;
const BANNER_MS = 2600;
const CONTROLS_HINT_SECONDS = 7;
const CONTROLS_TEXT = {
  keyboard: 'Appuie sur la lettre affichée sur la prise · Espace sur les touches dorées',
  touch: 'Touche le bouton de la lettre affichée sur la prise · Jeté sur les touches dorées',
};
const TIER_CLASSES = ['text-white/80', 'text-glow-cyan', 'text-glow-violet', 'text-glow-pink', 'text-glow-pink'];

export function useHudWriter() {
  const refs: HudRefs = useRef({});
  const last = useRef<Record<string, string>>({});
  const toastUntil = useRef(0);
  const bannerUntil = useRef(0);
  const zoneId = useRef('');

  return useMemo(() => {
    const write = (slot: Slot, key: string, apply: (el: HTMLElement) => void) => {
      const el = refs.current[slot];
      if (!el || last.current[slot] === key) return;
      last.current[slot] = key;
      apply(el);
    };

    const show = (slot: 'toast' | 'banner', text: string, until: MutableRefObject<number>, ms: number) => {
      const el = refs.current[slot];
      if (!el) return;
      el.textContent = text;
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
      until.current = performance.now() + ms;
    };

    const hide = (slot: 'toast' | 'banner', until: MutableRefObject<number>) => {
      const el = refs.current[slot];
      if (!el || until.current === 0 || performance.now() < until.current) return;
      until.current = 0;
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
    };

    return {
      refs,
      event(event: ClimbEvent, world: World) {
        if (event === 'relay') {
          const ledge = world.level.ledges[world.climber.checkpoint];
          show('toast', `Relais ${ledge.relay} / ${world.level.relays - 1} — point de reprise`, toastUntil, TOAST_MS);
          return;
        }
        const text = TOASTS[event];
        if (text) show('toast', text, toastUntil, TOAST_MS);
      },
      update(world: World, state: HudState) {
        const { climber } = world;
        const seconds = state.steps / STEPS_PER_SECOND;
        write('chrono', formatRunTime(stepsToMs(state.steps)), el => (el.textContent = formatRunTime(stepsToMs(state.steps))));
        const bonus = climber.bonusSteps > 0 ? `combo −${(stepsToMs(climber.bonusSteps) / 1000).toFixed(2)} s` : '';
        write('bonus', bonus, el => (el.textContent = bonus));
        const combo = climber.slipSteps > 0 ? 'slip' : climber.combo >= 2 ? `${climber.combo}` : '';
        write('combo', combo, el => {
          el.textContent = combo === 'slip' ? 'Glissade !' : combo ? `×${combo}` : '';
          el.className = `block text-sm font-black tabular-nums transition ${combo === 'slip' ? 'text-rose-300' : TIER_CLASSES[comboTier(climber.combo)]}`;
        });
        const altitude = state.course.baseAltitude + metersClimbed(climber.y - REACH.standingHands);
        write('altitude', String(altitude), el => (el.textContent = `${formatNumber(altitude)} m`));
        write('zone', state.zone.id, el => (el.textContent = state.zone.name));
        if (state.zone.id !== zoneId.current) {
          if (zoneId.current) show('banner', `${state.zone.name} · ${formatNumber(altitude)} m`, bannerUntil, BANNER_MS);
          zoneId.current = state.zone.id;
        }
        const stamina = Math.round((climber.stamina / STAMINA.max) * 100);
        write('stamina', String(stamina), el => {
          el.style.width = `${stamina}%`;
          el.style.background = stamina < 25 ? '#f87171' : stamina < 50 ? '#fbbf24' : 'linear-gradient(90deg,#67e8f9,#a78bfa)';
        });
        write('staminaWrap', stamina < 25 ? 'low' : 'ok', el => el.classList.toggle('animate-pulse', stamina < 25));
        const progress = Math.max(0, Math.min(1, climber.y / world.level.height));
        write('progress', progress.toFixed(3), el => (el.style.bottom = `${progress * 100}%`));
        const wind = state.gust !== 0 ? `Rafale ${state.gust > 0 ? '→' : '←'}` : state.warning !== 0 ? `Le vent se lève ${state.warning > 0 ? '→' : '←'}` : '';
        write('wind', wind, el => {
          el.textContent = wind;
          el.style.opacity = wind ? '1' : '0';
        });
        const hint = seconds < CONTROLS_HINT_SECONDS && climber.mode === 'stand' ? (state.touch ? 'touch' : 'keyboard') : state.hint ?? '';
        write('hint', hint, el => {
          el.textContent = hint === 'touch' || hint === 'keyboard' ? CONTROLS_TEXT[hint] : hint ? hintText(hint as Exclude<Hint, null>, state.touch) : '';
          el.style.opacity = hint ? '1' : '0';
        });
        hide('toast', toastUntil);
        hide('banner', bannerUntil);
      },
    };
  }, []);
}

interface HudProps {
  refs: HudRefs;
  character: AscensionCharacter;
  avatar: HTMLImageElement | null;
  course: AscensionCourse;
  level: Level;
  touch: boolean;
}

export function Hud({ refs, character, avatar, course, level, touch }: HudProps) {
  const set = (slot: Slot) => (el: HTMLElement | null) => {
    refs.current[slot] = el;
  };
  const relays = level.ledges.filter(ledge => ledge.relay > 0);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 text-white">
      <div className="top-below-overlay-3 absolute left-3 flex items-center gap-2 rounded-full border border-white/10 bg-night-950/55 py-1 pl-1 pr-3 backdrop-blur">
        <span className="grid size-8 place-items-center overflow-hidden rounded-full border-2" style={{ borderColor: character.look.jacket, background: character.look.jacketShade }}>
          {avatar ? <img src={avatar.src} alt="" className="size-full object-cover" /> : <span className="text-xs font-black">{character.name[0]}</span>}
        </span>
        <span className="leading-tight">
          <span className="block text-xs font-bold">{character.name}</span>
          <span className="block text-[10px] text-white/60">{course.name}</span>
        </span>
      </div>

      <div className="top-below-overlay-3 absolute left-1/2 -translate-x-1/2 rounded-xl border border-white/10 bg-night-950/55 px-3 py-1 text-center backdrop-blur">
        <span ref={set('chrono')} data-testid="ascension-chrono" className="block font-mono text-xl font-black tabular-nums">0:00.00</span>
        <span ref={set('bonus')} data-testid="ascension-bonus" className="block font-mono text-[10px] font-bold text-amber-200/90" />
        <span ref={set('combo')} data-testid="ascension-combo" className="block text-sm font-black" />
      </div>

      <div className="top-below-overlay-16 absolute right-3 text-right drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)] sm:top-below-overlay-3 sm:right-16">
        <span ref={set('altitude')} data-testid="ascension-altitude" className="block text-2xl font-black tabular-nums sm:text-3xl">{formatNumber(course.baseAltitude)} m</span>
        <span ref={set('zone')} className="block text-xs font-semibold uppercase tracking-wider text-white/75" />
      </div>

      <div className="absolute bottom-36 right-3 top-36 w-1.5 rounded-full bg-white/15 sm:bottom-24 sm:top-28">
        {relays.map(ledge => (
          <span key={ledge.id} className="absolute -left-0.5 h-0.5 w-2.5 bg-white/50" style={{ bottom: `${(ledge.y / level.height) * 100}%` }} />
        ))}
        <span className="absolute -left-1 -top-1 size-3.5 rounded-full bg-glow-pink shadow-[0_0_10px_#f472b6]" style={{ top: 0 }} />
        <span ref={set('progress')} className="absolute -left-1 size-3.5 translate-y-1/2 rounded-full border-2 border-white bg-glow-cyan" style={{ bottom: 0 }} />
      </div>

      <div className={`absolute inset-x-0 flex flex-col items-center gap-2 px-4 ${touch ? 'top-below-overlay-28 flex-col-reverse' : 'bottom-6'}`}>
        <p ref={set('hint')} className="max-w-md rounded-full bg-night-950/60 px-3 py-1 text-center text-xs font-semibold text-white/85 opacity-0 backdrop-blur transition-opacity" />
        <div ref={set('staminaWrap')} className="w-56 max-w-[70vw]">
          <div className="mb-0.5 flex justify-between text-[10px] font-bold uppercase tracking-wider text-white/70">
            <span>Souffle</span>
            <span ref={set('wind')} className="text-cyan-100 opacity-0 transition-opacity" />
          </div>
          <div className="h-2.5 overflow-hidden rounded-full border border-white/15 bg-night-950/60">
            <div ref={set('stamina')} data-testid="ascension-stamina" className="h-full rounded-full" style={{ width: '100%' }} />
          </div>
        </div>
      </div>

      <p ref={set('banner')} data-testid="ascension-zone-banner" className="absolute inset-x-0 top-1/4 text-center text-xl font-black uppercase tracking-[0.2em] text-white opacity-0 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)] transition duration-500" />
      <p ref={set('toast')} className="absolute inset-x-0 top-[34%] text-center text-sm font-bold text-amber-100 opacity-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] transition duration-300" />
    </div>
  );
}
