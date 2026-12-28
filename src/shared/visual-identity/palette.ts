export const PAPER = '#F3E9D9';
export const SHEET = '#FFF9F1';
export const INK = '#0E0E10';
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

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Encre lisible sur un fond : noir sur papier clair, crème sur un panneau foncé de thème acheté. */
export function inkOn(background: string): string {
  return luminance(background) > 0.32 ? INK : CREAM;
}
