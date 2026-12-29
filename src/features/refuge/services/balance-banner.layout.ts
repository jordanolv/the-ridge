export const BALANCE_BANNER_WIDTH = 1200;
export const BALANCE_BANNER_HEIGHT = 400;

/** Couleurs relevées sur la maquette validée, plus sombres que l'encre et le bleu de la palette. */
export const DIGITS_INK = '#09152A';
export const UNIT_BLUE = '#0981F3';
export const UNIT = 'RC';

export const MAX_FONT_SIZE = 240;
export const DIGITS_TRACKING = -0.015;
export const SLANT = Math.tan((11 * Math.PI) / 180);
const AMOUNT_LEFT = 46;
/** Pied de la montagne à hauteur du montant. */
export const AMOUNT_RIGHT = 618;
const DIGITS_MIDDLE_Y = 240;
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

/** Groupes séparés : l'espace d'Anton est bien plus large que l'écart des chiffres de la maquette. */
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

/** Plus grand corps qui tient entre le bord et la montagne : les largeurs sont proportionnelles au corps. */
export function fittedFontSize(groups: readonly string[], fonts: BalanceFonts): number {
  const width = rowWidth(groups, fonts, MAX_FONT_SIZE);
  if (width <= 0) return MAX_FONT_SIZE;
  return Math.min(MAX_FONT_SIZE, Math.floor((MAX_FONT_SIZE * (AMOUNT_RIGHT - AMOUNT_LEFT)) / width));
}

export function balanceLayout(groups: readonly string[], fonts: BalanceFonts): BalanceLayout {
  const fontSize = fittedFontSize(groups, fonts);
  const capHeight = fonts.capHeight * fontSize;
  const baseline = Math.round(DIGITS_MIDDLE_Y + capHeight / 2);
  let x = AMOUNT_LEFT;
  const digits = groups.map(text => {
    const placed = { text, x, baseline, fontSize };
    x += fonts.width(text, fontSize, DIGITS_TRACKING) + GROUP_GAP * fontSize;
    return placed;
  });
  x += (UNIT_GAP - GROUP_GAP) * fontSize;
  const unit = { text: UNIT, x, baseline: Math.round(baseline - UNIT_RISE * capHeight), fontSize: fontSize * UNIT_SCALE };
  return { digits, unit, slantOrigin: baseline };
}
