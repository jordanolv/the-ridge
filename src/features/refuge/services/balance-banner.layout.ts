export const BALANCE_BANNER_WIDTH = 1200;
export const BALANCE_BANNER_HEIGHT = 400;
export const BALANCE_THUMBNAIL_SIZE = 256;

export const DIGITS_INK = '#09152A';
export const UNIT_BLUE = '#0981F3';
export const UNIT = 'RC';

export const MAX_FONT_SIZE = 240;
export const THUMBNAIL_MAX_FONT_SIZE = 74;
export const THUMBNAIL_ART_TOP_Y = 92;
export const DIGITS_TRACKING = -0.015;
export const SLANT = Math.tan((11 * Math.PI) / 180);
const AMOUNT_LEFT = 46;
export const MOUNTAIN_FOOT_X = 618;
const DIGITS_MIDDLE_Y = 240;
const THUMBNAIL_MARGIN_X = 14;
const THUMBNAIL_MIDDLE_Y = 50;
const GROUP_GAP = 0.1;
const UNIT_GAP = 0.07;
const UNIT_SCALE = 0.53;
const UNIT_RISE = 0.106;

export interface BalanceFonts {
  /** Largeur du texte à la taille donnée, approche des chiffres comprise. */
  width(text: string, fontSize: number, tracking: number): number;
  /** Hauteur des chiffres pour une taille de 1. */
  capHeight: number;
}

export interface PlacedText {
  text: string;
  x: number;
  baseline: number;
  fontSize: number;
}

export interface BalanceLayout {
  digits: PlacedText[];
  unit: PlacedText;
  /** Le penché pivote sur la ligne de base des chiffres : leur pied reste à sa place. */
  slantOrigin: number;
}

const thousands = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function balanceGroups(money: number): string[] {
  return thousands.format(Number.isFinite(money) ? Math.round(money) : 0).split(',');
}

export const balanceLabel = (money: number) => `${balanceGroups(money).join(' ')} ${UNIT}`;

function rowWidth(groups: readonly string[], fonts: BalanceFonts, fontSize: number): number {
  const digits = groups.reduce((total, group) => total + fonts.width(group, fontSize, DIGITS_TRACKING), 0);
  const gaps = (groups.length - 1) * GROUP_GAP * fontSize;
  const unit = UNIT_GAP * fontSize + fonts.width(UNIT, fontSize * UNIT_SCALE, 0);
  const overhang = SLANT * fonts.capHeight * fontSize * (UNIT_RISE + UNIT_SCALE);
  return digits + gaps + unit + overhang;
}

function fitFontSize(groups: readonly string[], fonts: BalanceFonts, maxFontSize: number, maxWidth: number): number {
  const width = rowWidth(groups, fonts, maxFontSize);
  if (width <= 0) return maxFontSize;
  return Math.min(maxFontSize, Math.floor((maxFontSize * maxWidth) / width));
}

export function fittedFontSize(groups: readonly string[], fonts: BalanceFonts): number {
  return fitFontSize(groups, fonts, MAX_FONT_SIZE, MOUNTAIN_FOOT_X - AMOUNT_LEFT);
}

function placeAmount(groups: readonly string[], fonts: BalanceFonts, fontSize: number, startX: number, middleY: number): BalanceLayout {
  const capHeight = fonts.capHeight * fontSize;
  const baseline = Math.round(middleY + capHeight / 2);
  let x = startX;
  const digits = groups.map(text => {
    const placed = { text, x, baseline, fontSize };
    x += fonts.width(text, fontSize, DIGITS_TRACKING) + GROUP_GAP * fontSize;
    return placed;
  });
  x += (UNIT_GAP - GROUP_GAP) * fontSize;
  const unit = { text: UNIT, x, baseline: Math.round(baseline - UNIT_RISE * capHeight), fontSize: fontSize * UNIT_SCALE };
  return { digits, unit, slantOrigin: baseline };
}

export function balanceLayout(groups: readonly string[], fonts: BalanceFonts): BalanceLayout {
  const fontSize = fittedFontSize(groups, fonts);
  return placeAmount(groups, fonts, fontSize, AMOUNT_LEFT, DIGITS_MIDDLE_Y);
}

export function balanceThumbnailLayout(groups: readonly string[], fonts: BalanceFonts): BalanceLayout {
  const fontSize = fitFontSize(groups, fonts, THUMBNAIL_MAX_FONT_SIZE, BALANCE_THUMBNAIL_SIZE - THUMBNAIL_MARGIN_X * 2);
  const startX = Math.max(THUMBNAIL_MARGIN_X, Math.round((BALANCE_THUMBNAIL_SIZE - rowWidth(groups, fonts, fontSize)) / 2));
  return placeAmount(groups, fonts, fontSize, startX, THUMBNAIL_MIDDLE_Y);
}
