import { readFileSync } from 'node:fs';
import path from 'node:path';
import { INK, SKY } from './palette';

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
