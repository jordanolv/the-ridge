import { mono, SLANT } from '../../../../../shared/visual-identity/nodes';
import { box, text, type CardNode } from '../engine/elements';
import type { ThemeStyle } from '../engine/themes';
import { toneOf } from '../engine/tone';
import { panelTitle } from './panel';

const clamp = (ratio: number) => Math.min(1, Math.max(0, ratio));

const track = () => box({ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'currentColor', opacity: 0.13 });

/** Jauge inclinée de la maquette « nuit » : libellé « / », valeur à droite, précision dans la barre. */
export function progressBar(title: string, value: string, ratio: number, caption: string, theme: ThemeStyle): CardNode {
  const percent = clamp(ratio);
  const tone = toneOf(theme);
  return box(
    { flexDirection: 'column', flex: 1, gap: 10, minWidth: 0 },
    box(
      { justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
      panelTitle(title, theme),
      text({ ...mono(15), color: tone.ink, whiteSpace: 'nowrap' }, value),
    ),
    box(
      { position: 'relative', height: 30, alignItems: 'center', transform: SLANT, overflow: 'hidden' },
      track(),
      percent > 0 && box({ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${percent * 100}%`, minWidth: 12, backgroundColor: theme.accent }),
      text({ ...mono(14, { letterSpacing: 1 }), color: tone.ink, marginLeft: 12, whiteSpace: 'nowrap', transform: 'skewX(8deg)' }, caption),
    ),
  );
}

/** Jauge fine sans texte, pour les listes (raretés, taux de victoire…). */
export function meter(ratio: number, color: string, height = 10): CardNode {
  const percent = clamp(ratio);
  return box(
    { position: 'relative', height, flexGrow: 1, overflow: 'hidden', transform: SLANT },
    track(),
    percent > 0 && box({ width: `${percent * 100}%`, minWidth: height, backgroundColor: color }),
  );
}
