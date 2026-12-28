import { readFileSync } from 'node:fs';
import path from 'node:path';
import { INK, SKY } from './palette';

type Point = [number, number];

const STEPS = 140;

/** Tirage reproductible : une même graine redonne le même trait, donc la même image. */
function seeded(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (value: number) => value.toFixed(1);
const stroke = (width: number, color = SKY, opacity = 1) =>
  `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${opacity}"`;

export function feltRing(cx: number, cy: number, rx: number, ry: number, seed = 1, width = 5): string {
  const random = seeded(seed);
  const tilt = (random() - 0.5) * 0.25;
  const start = random() * Math.PI * 2;
  const points: Point[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const a = start + (i / STEPS) * Math.PI * 2 * 1.35;
    const wobble = 1 + (random() - 0.5) * 0.012 + (i / STEPS) * 0.07;
    const x = Math.cos(a) * rx * wobble;
    const y = Math.sin(a) * ry * wobble;
    points.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${n(x)},${n(y)}`).join(' ');
  return `<path d="${d}" ${stroke(width)}/><path d="${d}" ${stroke(width * 0.35, '#7d8cf2', 0.55)} transform="translate(1.5,-1)"/>`;
}

export function feltArrow(from: Point, to: Point, bend = 0.25, width = 5): string {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const cx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const cy = (y1 + y2) / 2 + (x2 - x1) * bend;
  const angle = Math.atan2(y2 - cy, x2 - cx);
  const head = width * 3.6;
  const wing = (side: number): Point => [x2 - head * Math.cos(angle + side * 0.5), y2 - head * Math.sin(angle + side * 0.5)];
  const [lx, ly] = wing(1);
  const [rx, ry] = wing(-1);
  return `<path d="M${n(x1)},${n(y1)} Q${n(cx)},${n(cy)} ${n(x2)},${n(y2)} M${n(lx)},${n(ly)} L${n(x2)},${n(y2)} L${n(rx)},${n(ry)}" ${stroke(width)}/>`;
}

export function splatter(cx: number, cy: number, seed = 1, spread = 40): string {
  const random = seeded(seed);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = random() * Math.PI * 2;
    const distance = spread * (0.2 + random() * 0.8);
    const radius = i === 0 ? 6 + random() * 3 : 1.5 + random() * 3;
    return `<circle cx="${n(cx + Math.cos(angle) * distance)}" cy="${n(cy + Math.sin(angle) * distance)}" r="${n(radius)}" fill="${SKY}"/>`;
  }).join('');
}

export function svg(width: number, height: number, body: string): Buffer {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`);
}

const markCache = new Map<string, Buffer>();

function mark(file: string, color: string): Buffer {
  const key = `${file}:${color}`;
  let data = markCache.get(key);
  if (!data) {
    data = Buffer.from(readFileSync(path.join(process.cwd(), 'assets/visual-identity', file), 'utf-8').replace(new RegExp(INK, 'g'), color));
    markCache.set(key, data);
  }
  return data;
}

/** La montagne seule du logo (proportions 668 × 344). */
export const mountainMark = (color = INK) => mark('ridge-mountain.svg', color);

/** Le logo complet, montagne et « THE RIDGE » (proportions 892 × 520). */
export const ridgeLogo = (color = INK) => mark('ridge-logo.svg', color);

export function feltUnderline(width: number, seed = 1, strokeWidth = 5, color = SKY): string {
  const random = seeded(seed);
  const y = (base: number) => n(base + (random() - 0.5) * 6);
  const x = (ratio: number) => n(width * ratio);
  return `<path d="M4,${y(16)} C${x(0.19)},${y(6)} ${x(0.47)},${y(22)} ${x(0.66)},${y(11)} S${x(0.94)},${y(14)} ${n(width - 4)},${y(9)}" ${stroke(strokeWidth, color)}/>`;
}

/** Le sommet détouré des bannières, traits de feutre compris (proportions 960 × 513). */
export const SUMMIT_STICKER_RATIO = 960 / 513;

let sticker: Buffer | null = null;

export function summitSticker(): Buffer {
  sticker ??= readFileSync(path.join(process.cwd(), 'assets/visual-identity', 'summit-sticker.webp'));
  return sticker;
}

let paper: Buffer | null = null;

/** Papier crème granuleux à fumées grises et bleues de la DA (carré, à poser en `cover`). */
export function paperTexture(): Buffer {
  paper ??= readFileSync(path.join(process.cwd(), 'assets/visual-identity', 'paper.jpg'));
  return paper;
}
