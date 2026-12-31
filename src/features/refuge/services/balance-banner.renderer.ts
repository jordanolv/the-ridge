import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { DISPLAY_FONT_FILE, fontPath } from '../../../shared/visual-identity/fonts';
import {
  BALANCE_BANNER_HEIGHT,
  BALANCE_BANNER_WIDTH,
  BALANCE_THUMBNAIL_SIZE,
  balanceGroups,
  balanceLayout,
  balanceThumbnailLayout,
  DIGITS_INK,
  DIGITS_TRACKING,
  SLANT,
  THUMBNAIL_ART_TOP_Y,
  UNIT_BLUE,
  type BalanceFonts,
  type BalanceLayout,
  type PlacedText,
} from './balance-banner.layout';

export const BALANCE_BACKGROUND_PATH = path.join(process.cwd(), 'assets', 'refuge', 'solde.jpg');
const FONT_FAMILY = 'RefugeSoldeAnton';
const JPEG_QUALITY = 85;
const THUMBNAIL_JPEG_QUALITY = 88;
const CACHED_AMOUNTS = 64;
const THUMBNAIL_PAPER_SOURCE = { sx: 200, sy: 144, sw: 256, sh: 256 };
const THUMBNAIL_ART_SOURCE = { sx: 620, sy: 0, sw: 580, sh: 400 };
const THUMBNAIL_ART_OVERFLOW_RIGHT = 8;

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

function drawAmount(context: SKRSContext2D, layout: BalanceLayout): void {
  context.save();
  context.setTransform(1, 0, -SLANT, 1, SLANT * layout.slantOrigin, 0);
  for (const group of layout.digits) fillText(context, group, DIGITS_INK, DIGITS_TRACKING);
  fillText(context, layout.unit, UNIT_BLUE, 0);
  context.restore();
}

async function draw(background: Image, groups: readonly string[]): Promise<Buffer> {
  const canvas = createCanvas(BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  const context = canvas.getContext('2d');
  context.drawImage(background, 0, 0, BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  drawAmount(context, balanceLayout(groups, canvasFonts(context)));
  return canvas.encode('jpeg', JPEG_QUALITY);
}

async function drawThumbnail(background: Image, groups: readonly string[]): Promise<Buffer> {
  const canvas = createCanvas(BALANCE_THUMBNAIL_SIZE, BALANCE_THUMBNAIL_SIZE);
  const context = canvas.getContext('2d');
  const { sx: psx, sy: psy, sw: psw, sh: psh } = THUMBNAIL_PAPER_SOURCE;
  context.drawImage(background, psx, psy, psw, psh, 0, 0, BALANCE_THUMBNAIL_SIZE, BALANCE_THUMBNAIL_SIZE);

  const artHeight = BALANCE_THUMBNAIL_SIZE - THUMBNAIL_ART_TOP_Y;
  const artWidth = Math.round((artHeight * THUMBNAIL_ART_SOURCE.sw) / THUMBNAIL_ART_SOURCE.sh);
  const { sx, sy, sw, sh } = THUMBNAIL_ART_SOURCE;
  context.drawImage(background, sx, sy, sw, sh, BALANCE_THUMBNAIL_SIZE - artWidth + THUMBNAIL_ART_OVERFLOW_RIGHT, THUMBNAIL_ART_TOP_Y, artWidth, artHeight);

  drawAmount(context, balanceThumbnailLayout(groups, canvasFonts(context)));
  return canvas.encode('jpeg', THUMBNAIL_JPEG_QUALITY);
}

function cachedByAmount(
  background: () => Promise<Image>,
  render: (image: Image, groups: readonly string[]) => Promise<Buffer>,
  capacity = CACHED_AMOUNTS,
): BalanceBannerRender {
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
    const pending = background().then(image => render(image, groups));
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
    if (cache.size > capacity) cache.delete(cache.keys().next().value!);
    return pending;
  };
}

export function balanceBannerRenderer(background: () => Promise<Image>, capacity = CACHED_AMOUNTS): BalanceBannerRender {
  return cachedByAmount(background, draw, capacity);
}

export function balanceThumbnailRenderer(background: () => Promise<Image>, capacity = CACHED_AMOUNTS): BalanceBannerRender {
  return cachedByAmount(background, drawThumbnail, capacity);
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
export const renderBalanceThumbnail = balanceThumbnailRenderer(balanceBannerBackground);

export async function warmUpBalanceBanner(): Promise<void> {
  await Promise.all([renderBalanceBanner(0), renderBalanceThumbnail(0)]);
}
