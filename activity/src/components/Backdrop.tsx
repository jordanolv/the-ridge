import { brandUrl } from '../lib/api';

function Scenery() {
  return (
    <>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#1b1f4a_0%,_#070814_70%)]" />
      <img src={brandUrl('background')} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover opacity-70" onError={e => e.currentTarget.remove()} />
      <div className="absolute inset-0 bg-gradient-to-b from-night-950/10 via-night-950/45 to-night-950/85" />
    </>
  );
}

/** Le fond crème de l'Activity, assombri. Lisse exprès : un grain trahirait le redessin partiel du flou des cartes en verre. */
export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <Scenery />
    </div>
  );
}

/**
 * Le décor flouté, posé sous un panneau `glass-frame` qui ne bouge pas. Un `backdrop-filter` sur ce panneau
 * fait redessiner à moitié les cartes en verre voisines à chaque survol (Chromium, donc Discord) :
 * une bande verticale plus claire les traverse sur toute la hauteur. Agrandi pour que le flou ne
 * pâlisse pas au bord de l'écran.
 */
export function FrostedBackdrop() {
  return (
    <div aria-hidden data-testid="frosted-backdrop" className="pointer-events-none absolute inset-0 -z-10 [clip-path:inset(0_round_calc(1rem-1px))]">
      <div className="fixed inset-0 scale-[1.12] blur-xl">
        <Scenery />
      </div>
      <div className="glass-tint absolute inset-0" />
    </div>
  );
}
