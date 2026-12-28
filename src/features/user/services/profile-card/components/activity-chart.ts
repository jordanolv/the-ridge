import { display } from '../../../../../shared/visual-identity/nodes';
import { box, image, rgba, text, type CardNode } from '../engine/elements';
import { formatDurationShort } from '../engine/format';
import type { DailyTotal } from '../engine/series';

interface DayActivity {
  date: Date;
  time: number;
}

const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const DAYS = 7;

interface Point {
  x: number;
  y: number;
}

function smoothPath(points: Point[], step: number): string {
  return points
    .map((p, i) => {
      if (i === 0) return `M${p.x},${p.y}`;
      const prev = points[i - 1];
      return `C${prev.x + step * 0.4},${prev.y} ${p.x - step * 0.4},${p.y} ${p.x},${p.y}`;
    })
    .join(' ');
}

/** Temps vocal des 7 derniers jours, sur fond de la semaine d'avant. `fortnight` : 14 jours, du plus ancien. */
export function activityChart(fortnight: DailyTotal[], width: number, height: number, accent: string, ink: string): CardNode {
  const previous = fortnight.slice(0, DAYS).map(d => ({ date: d.date, time: d.total }));
  const current = fortnight.slice(DAYS).map(d => ({ date: d.date, time: d.total }));

  const left = width * 0.04;
  const top = height * 0.15;
  const chartWidth = width - left * 2;
  const baseline = height * 0.82;
  const chartHeight = baseline - top;
  const step = chartWidth / (DAYS - 1);
  const max = Math.max(...current.map(d => d.time), ...previous.map(d => d.time), 1);

  const toPoints = (week: DayActivity[]) => week.map((d, i) => ({ x: left + i * step, y: baseline - (d.time / max) * chartHeight }));
  const currentPoints = toPoints(current);
  const previousPoints = toPoints(previous);

  const area = (points: Point[]) =>
    `${smoothPath(points, step)} L${points[points.length - 1].x},${baseline} L${points[0].x},${baseline} Z`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="current" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.4"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0.04"/>
      </linearGradient>
    </defs>
    <line x1="${left}" y1="${baseline}" x2="${left + chartWidth}" y2="${baseline}" stroke="${ink}" stroke-width="2"/>
    <path d="${smoothPath(previousPoints, step)}" fill="none" stroke="${rgba(ink, 0.4)}" stroke-width="2.5" stroke-dasharray="7 7" stroke-linecap="round"/>
    <path d="${area(currentPoints)}" fill="url(#current)"/>
    <path d="${smoothPath(currentPoints, step)}" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>
    ${currentPoints.map(p => `<circle cx="${p.x}" cy="${p.y}" r="6" fill="${accent}" stroke="${ink}" stroke-width="2.5"/>`).join('')}
  </svg>`;

  const centeredAt = (x: number, y: number, style: Record<string, string | number>, content: string) =>
    box({ position: 'absolute', left: x - 60, top: y, width: 120, justifyContent: 'center' }, text(style, content));

  return box(
    { position: 'relative', width, height },
    image(Buffer.from(svg), { position: 'absolute', left: 0, top: 0, width, height }),
    ...current.flatMap((d, i) => [
      d.time > 0 && centeredAt(currentPoints[i].x, currentPoints[i].y - 52, display(30), formatDurationShort(d.time)),
      centeredAt(currentPoints[i].x, baseline + 12, { ...display(22), opacity: 0.6 }, DAY_NAMES[(d.date.getUTCDay() + 6) % 7].toLocaleUpperCase('fr-FR')),
    ]),
    box(
      { position: 'absolute', left, bottom: 14, width: chartWidth, justifyContent: 'space-between', ...display(22), letterSpacing: 0.5 },
      box({ alignItems: 'center', gap: 10 }, box({ width: 30, height: 6, borderRadius: 3, backgroundColor: accent }), text({}, 'CETTE SEMAINE')),
      box({ alignItems: 'center', gap: 10, opacity: 0.55 }, box({ width: 30, height: 0, borderTop: '3px dashed currentColor' }), text({}, 'SEMAINE PRÉCÉDENTE')),
    ),
  );
}
