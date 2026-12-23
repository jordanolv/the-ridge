import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { KeyLabels } from '../keyboard-layout';
import { KeyCap } from '../KeyCap';
import { MenuButton } from '../screens/ui';

function Rule({ visual, title, children }: { visual: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.04] p-3">
      <span className="flex w-24 shrink-0 justify-center gap-1">{visual}</span>
      <span>
        <b className="block text-sm font-black">{title}</b>
        <span className="text-xs text-white/70">{children}</span>
      </span>
    </li>
  );
}

export function Tutorial({ labels, touch, onDone }: { labels: KeyLabels; touch: boolean; onDone: () => void }) {
  const jete = touch ? 'le bouton Jeté' : 'Espace';
  return (
    <div data-testid="ascension-tutorial" className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-night-950/65 p-5 backdrop-blur-sm">
      <div className="glass animate-rise w-full max-w-md p-5">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-glow-cyan">Avant de partir</p>
        <h2 className="mt-1 text-2xl font-black">Une touche par prise</h2>
        <ul className="mt-4 flex flex-col gap-2">
          <Rule visual={<KeyCap hold="KeyW" labels={labels} />} title="Lis la touche, attrape la prise">
            Chaque prise à portée affiche sa lettre : {touch ? 'touche le même bouton' : 'appuie sur la même touche'} pour l’attraper. Les lettres en sourdine annoncent la suite.
          </Rule>
          <Rule visual={<KeyCap hold="Space" labels={labels} />} title="Touche dorée : le jeté">
            Prise trop haute pour le bras : {jete} pour sauter jusqu’à elle. Ça coûte du souffle.
          </Rule>
          <Rule
            visual={
              <span className="inline-grid h-9 min-w-9 place-items-center rounded-lg border-2 border-b-4 border-rose-400/80 bg-night-950/75 text-base font-black text-rose-200">
                {labels.KeyS}
              </span>
            }
            title="Mauvaise touche : tu glisses"
          >
            La main ne répond plus un instant et le souffle baisse. Pas de chute tant qu’il en reste.
          </Rule>
          <Rule
            visual={
              <span className="font-mono text-lg font-black text-glow-pink">
                ×12
              </span>
            }
            title="Enchaîne pour le combo"
          >
            Les bonnes touches sans traîner retirent du temps au chrono. Plus haut, il faut aller plus vite.
          </Rule>
        </ul>
        <p className="mt-3 text-center text-xs text-white/55">Le souffle fond sur les petites prises et revient sur les grosses et sur les vires.</p>
        <div className="mt-4">
          <MenuButton primary autoFocus testId="ascension-tutorial-go" icon={<Play size={18} />} onClick={onDone}>
            C’est parti
          </MenuButton>
        </div>
      </div>
    </div>
  );
}
