import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { DISPLAY_FONT_FILE, fontPath } from '../../../shared/visual-identity/fonts';
import {
  BALANCE_BANNER_HEIGHT, BALANCE_BANNER_WIDTH, balanceGroups, balanceLayout, DIGITS_INK, DIGITS_TRACKING, SLANT, UNIT_BLUE, type BalanceFonts, type PlacedText,
} from './balance-banner.layout';

export const BALANCE_BACKGROUND_PATH = path.join(process.cwd(), 'assets', 'refuge', 'solde.jpg');
const FONT_FAMILY = 'RefugeSoldeAnton';
const JPEG_QUALITY = 85;
const CACHED_AMOUNTS = 64;

export type BalanceBannerRender = (money: number) => Promise<Buffer>;

function useFont(context: SKRSContext2D, fontSize: number, tracking: number): void {
  context.font = `${fontSize}px "${FONT_FAMILY}"`;
  context.letterSpacing = `${tracking * fontSize}px`;
}

function canvasFonts(context: SKRSContext2D): BalanceFonts {
  useFont(context, 100, 0);
  return {
    capHeight: context.measureText('0').actualBoundingBoxAscent / 100,
    width(text, fontSize, tracking) {
      useFont(context, fontSize, tracking);
      return context.measureText(text).width;
    },
  };
}

function fillText(context: SKRSContext2D, { text, x, baseline, fontSize }: PlacedText, color: string, tracking: number): void {
  useFont(context, fontSize, tracking);
  context.fillStyle = color;
  context.fillText(text, x, baseline);
}

async function loadBackground(): Promise<Image> {
  if (!GlobalFonts.registerFromPath(fontPath(DISPLAY_FONT_FILE), FONT_FAMILY)) throw new Error(`Police ${DISPLAY_FONT_FILE} illisible`);
  return loadImage(readFileSync(BALANCE_BACKGROUND_PATH));
}

async function draw(background: Image, groups: readonly string[]): Promise<Buffer> {
  const canvas = createCanvas(BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  const context = canvas.getContext('2d');
  context.drawImage(background, 0, 0, BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  const layout = balanceLayout(groups, canvasFonts(context));
  context.setTransform(1, 0, -SLANT, 1, SLANT * layout.slantOrigin, 0);
  for (const group of layout.digits) fillText(context, group, DIGITS_INK, DIGITS_TRACKING);
  fillText(context, layout.unit, UNIT_BLUE, 0);
  return canvas.encode('jpeg', JPEG_QUALITY);
}

/** L'image ne dépend que du montant : la garder par montant ne peut jamais afficher un solde périmé. */
export function balanceBannerRenderer(background: () => Promise<Image>, capacity = CACHED_AMOUNTS): BalanceBannerRender {
  const cache = new Map<string, Promise<Buffer>>();
  return money => {
    const groups = balanceGroups(money);
    const key = groups.join(' ');
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    const pending = background().then(image => draw(image, groups));
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
    if (cache.size > capacity) cache.delete(cache.keys().next().value!);
    return pending;
  };
}

let background: Promise<Image> | null = null;

export function balanceBannerBackground(): Promise<Image> {
  if (!background) {
    background = loadBackground();
    background.catch(() => (background = null));
  }
  return background;
}

export const renderBalanceBanner = balanceBannerRenderer(balanceBannerBackground);

/** Police enregistrée, fond décodé et premier encodage faits avant le premier clic. */
export async function warmUpBalanceBanner(): Promise<void> {
  await renderBalanceBanner(0);
}
