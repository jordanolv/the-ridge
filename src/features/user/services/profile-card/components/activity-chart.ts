import { display, mono, SLANT } from '../../../../../shared/visual-identity/nodes';
import { box, image, rgba, text, type CardNode } from '../engine/elements';
import { formatDurationShort } from '../engine/format';
import type { DailyTotal } from '../engine/series';

const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const DAYS = 7;
const DAY_LABEL_HEIGHT = 22;
const VALUE_LABEL_WIDTH = 64;

interface Point {
  x: number;
  y: number;
}

const polyline = (points: Point[]) => points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/** Temps vocal des 7 derniers jours, en pointillé la semaine d'avant. `fortnight` : 14 jours, du plus ancien. */
export function activityChart(fortnight: DailyTotal[], width: number, height: number, accent: string, ink: string): CardNode {
  const previous = fortnight.slice(0, DAYS).map(d => d.total);
  const current = fortnight.slice(DAYS);

  const top = 44;
  const baseline = height - DAY_LABEL_HEIGHT;
  const step = (width - VALUE_LABEL_WIDTH) / (DAYS - 1);
  const max = Math.max(...current.map(d => d.total), ...previous, 1);

  const toPoints = (week: number[]) => week.map((time, i) => ({ x: i * step + 2, y: baseline - (time / max) * (baseline - top) }));
  const currentPoints = toPoints(current.map(d => d.total));
  const previousPoints = toPoints(previous);
  const last = currentPoints[currentPoints.length - 1];
  const area = `${polyline(currentPoints)} L${last.x.toFixed(1)},${baseline} L${currentPoints[0].x.toFixed(1)},${baseline} Z`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${baseline}" viewBox="0 0 ${width} ${baseline}">
    <path d="${polyline(previousPoints)}" fill="none" stroke="${rgba(ink, 0.5)}" stroke-width="2" stroke-dasharray="6 6"/>
    <path d="${area}" fill="${accent}" fill-opacity="0.18"/>
    <path d="${polyline(currentPoints)}" fill="none" stroke="${accent}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`;

  return box(
    { position: 'relative', width, height },
    image(Buffer.from(svg), { position: 'absolute', left: 0, top: 0, width, height: baseline }),
    ...current.flatMap((d, i) => [
      d.total > 0 &&
        box(
          { position: 'absolute', left: currentPoints[i].x, top: currentPoints[i].y - 40, width: VALUE_LABEL_WIDTH * 1.6 },
          text({ ...display(30, { lineHeight: 1.1 }), transform: SLANT, whiteSpace: 'nowrap' }, formatDurationShort(d.total).toLocaleUpperCase('fr-FR')),
        ),
      box(
        { position: 'absolute', left: currentPoints[i].x, top: baseline + 4, width: VALUE_LABEL_WIDTH },
        text({ ...mono(13), opacity: 0.62 }, DAY_NAMES[(d.date.getUTCDay() + 6) % 7].toLocaleUpperCase('fr-FR')),
      ),
    ]),
  );
}
