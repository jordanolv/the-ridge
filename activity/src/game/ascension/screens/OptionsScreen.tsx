import type { ReactNode } from 'react';
import type { GameOptions, TouchMode } from '../settings';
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
  ['↑ ← → ↓  ou  Z Q S D / W A S D', 'Saisir la prise dans cette direction (maintenir pour enchaîner)'],
  ['Espace', 'Sauter depuis une vire, ou jeté vers la prise visée'],
  ['↓ + Espace', 'Lâcher la prise (désescalade express)'],
  ['Échap / P', 'Pause'],
];

const TOUCH: [TouchMode, string][] = [
  ['auto', 'Auto'],
  ['always', 'Toujours'],
  ['never', 'Jamais'],
];

export function OptionsScreen({ options, onChange, onBack }: { options: GameOptions; onChange: (patch: Partial<GameOptions>) => void; onBack: () => void }) {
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
          <div className="flex items-center justify-between gap-3 py-2">
            <span className="font-semibold">Contrôles tactiles</span>
            <div className="flex rounded-full border border-white/15 p-0.5">
              {TOUCH.map(([mode, label]) => (
                <button key={mode} aria-pressed={options.touch === mode} onClick={() => onChange({ touch: mode })} className={`rounded-full px-3 py-1 text-xs font-bold ${options.touch === mode ? 'bg-glow-cyan text-night-950' : 'text-white/70'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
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
            <li><b className="text-white">Pouce gauche</b> : un stick apparaît sous le doigt, oriente-le vers la prise.</li>
            <li><b className="text-white">Pouce droit</b> : SAUT pour le jeté. Stick vers le bas + SAUT pour lâcher.</li>
            <li>Le souffle fond sur les réglettes, les plats et dans les surplombs ; il revient sur les grosses prises et les vires.</li>
          </ul>
        </Section>
      </div>
    </ScreenFrame>
  );
}
