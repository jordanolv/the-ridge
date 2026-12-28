import { display } from '../../../../../shared/visual-identity/nodes';
import { box, text, type CardNode } from '../engine/elements';
import { overline } from './stat-card';

const clamp = (ratio: number) => Math.min(1, Math.max(0, ratio));

const track = (height: number) =>
  box({ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: height / 2, backgroundColor: 'currentColor', opacity: 0.1 });

export function progressBar(title: string, value: string, ratio: number, caption: string, fill: string, captionColor: string): CardNode {
  const percent = clamp(ratio);
  return box(
    { flexDirection: 'column', flex: 1, gap: 10 },
    box(
      { justifyContent: 'space-between', alignItems: 'baseline' },
      overline(title, 19),
      text({ ...display(24) }, value),
    ),
    box(
      {
        position: 'relative',
        height: 30,
        borderRadius: 15,
        border: '2px solid currentColor',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      },
      track(30),
      percent > 0 && box({ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${percent * 100}%`, minWidth: 26, backgroundColor: fill }),
      text({ ...display(16), color: captionColor, letterSpacing: 0.5 }, caption),
    ),
  );
}

/** Jauge fine sans texte, pour les listes (raretés, taux de victoire…). */
export function meter(ratio: number, color: string, height = 10): CardNode {
  const percent = clamp(ratio);
  return box(
    { position: 'relative', height, borderRadius: height / 2, flexGrow: 1, overflow: 'hidden' },
    track(height),
    percent > 0 && box({ width: `${percent * 100}%`, minWidth: height, borderRadius: height / 2, backgroundColor: color }),
  );
}
