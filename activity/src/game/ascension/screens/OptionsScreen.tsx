import type { ReactNode } from 'react';
import type { LayoutChoice } from '../keyboard-layout';
import { KeyCap } from '../KeyCap';
import type { GameOptions, TouchMode } from '../settings';
import { useKeyLabels } from '../use-key-labels';
import { ScreenFrame } from './ui';

function Toggle({ label, value, onChange, testId }: { label: string; value: boolean; onChange: (value: boolean) => void; testId?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
      <span className="font-semibold">{label}</span>
      <button
        role="switch"
        aria-checked={value}
        data-testid={testId}
        onClick={() => onChange(!value)}
        className={`relative h-6 w-11 rounded-full transition ${value ? 'bg-glow-cyan' : 'bg-white/20'}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass p-4">
      <h3 className="mb-2 text-xs font-black uppercase tracking-[0.2em] text-white/55">{title}</h3>
      {children}
    </section>
  );
}

const KEYS: [string, string][] = [
  ['Z Q S D  ·  W A S D en QWERTY', 'Attraper la prise qui affiche cette lettre (les flèches marchent aussi)'],
  ['Espace', 'Jeté vers la prise à la touche dorée, trop haute pour le bras'],
  ['Échap / P', 'Pause'],
];

const TOUCH: [TouchMode, string][] = [
  ['auto', 'Auto'],
  ['always', 'Toujours'],
  ['never', 'Jamais'],
];

const LAYOUTS: [LayoutChoice, string][] = [
  ['auto', 'Auto'],
  ['azerty', 'AZERTY'],
  ['qwerty', 'QWERTY'],
];

function Segmented<T extends string>({ label, choices, value, onChange, testId }: { label: string; choices: [T, string][]; value: T; onChange: (value: T) => void; testId?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2" data-testid={testId}>
      <span className="font-semibold">{label}</span>
      <div className="flex rounded-full border border-white/15 p-0.5">
        {choices.map(([choice, text]) => (
          <button key={choice} aria-pressed={value === choice} onClick={() => onChange(choice)} className={`rounded-full px-3 py-1 text-xs font-bold ${value === choice ? 'bg-glow-cyan text-night-950' : 'text-white/70'}`}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function OptionsScreen({ options, onChange, onBack }: { options: GameOptions; onChange: (patch: Partial<GameOptions>) => void; onBack: () => void }) {
  const { labels } = useKeyLabels(options.keyboard);
  return (
    <ScreenFrame title="Options" onBack={onBack} testId="ascension-options">
      <div className="grid gap-3 md:grid-cols-2">
        <Section title="Son">
          <Toggle label="Effets sonores" value={options.sound} onChange={sound => onChange({ sound })} testId="option-sound" />
          <label className="flex items-center justify-between gap-3 py-2">
            <span className="font-semibold">Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={options.volume} onChange={e => onChange({ volume: Number(e.target.value) })} className="w-40 accent-cyan-300" />
          </label>
          <Toggle label="Vent d’ambiance" value={options.ambience} onChange={ambience => onChange({ ambience })} />
        </Section>
        <Section title="Aide">
          <Toggle label="Entourer les prises à portée" value={options.showReach} onChange={showReach => onChange({ showReach })} />
          <Segmented label="Contrôles tactiles" choices={TOUCH} value={options.touch} onChange={touch => onChange({ touch })} />
          <Segmented label="Clavier" choices={LAYOUTS} value={options.keyboard} onChange={keyboard => onChange({ keyboard })} testId="option-keyboard" />
          <button onClick={() => onChange({ tutorialSeen: false })} disabled={!options.tutorialSeen} className="mt-1 w-full rounded-full border border-white/15 py-1.5 text-xs font-bold text-white/80 transition hover:bg-white/10 disabled:opacity-40">
            {options.tutorialSeen ? 'Revoir le tutoriel au prochain départ' : 'Le tutoriel s’affichera au prochain départ'}
          </button>
        </Section>
        <Section title="Commandes clavier">
          <ul className="flex flex-col gap-2 text-sm">
            {KEYS.map(([key, action]) => (
              <li key={key} className="flex flex-col">
                <kbd className="font-mono text-xs font-bold text-glow-cyan">{key}</kbd>
                <span className="text-white/75">{action}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Commandes tactiles">
          <ul className="flex flex-col gap-2 text-sm text-white/75">
            <li className="flex items-center gap-2">
              <span className="flex gap-1">
                {(['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const).map(key => (
                  <KeyCap key={key} hold={key} labels={labels} size="sm" />
                ))}
              </span>
              <span><b className="text-white">Pouce droit</b> : la croix des quatre lettres.</span>
            </li>
            <li><b className="text-white">Pouce gauche</b> : Jeté, pour les prises à la touche dorée.</li>
            <li>Une mauvaise touche fait glisser : la main ne répond plus un instant et le souffle baisse.</li>
            <li>Le souffle fond sur les réglettes, les plats et dans les surplombs ; il revient sur les grosses prises et les vires.</li>
          </ul>
        </Section>
      </div>
    </ScreenFrame>
  );
}
