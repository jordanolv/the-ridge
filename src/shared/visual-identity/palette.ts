export const PAPER = '#F3E9D9';
export const SHEET = '#FFF9F1';
export const INK = '#16212F';
export const CREAM = '#F6EEE2';
export const SKY = '#4DB2F0';

export const MEDALS = ['#F2C230', '#C9CED6', '#D98C4F'] as const;

function channels(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Une couleur translucide posée sur une autre, ramenée à une seule couleur rgba. */
export function over(top: string, topAlpha: number, bottom: string, bottomAlpha: number): string {
  const alpha = topAlpha + bottomAlpha * (1 - topAlpha);
  if (alpha === 0) return rgba(bottom, 0);
  const [tr, tg, tb] = channels(top);
  const [br, bg, bb] = channels(bottom);
  const mix = (t: number, b: number) => Math.round((t * topAlpha + b * bottomAlpha * (1 - topAlpha)) / alpha);
  return `rgba(${mix(tr, br)}, ${mix(tg, bg)}, ${mix(tb, bb)}, ${Number(alpha.toFixed(3))})`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function inkOn(background: string): string {
  return luminance(background) > 0.32 ? INK : CREAM;
}
