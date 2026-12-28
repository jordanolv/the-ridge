import { display, SLANT } from '../../../../../shared/visual-identity/nodes';
import { text, type CardNode } from '../engine/elements';
import type { Rect } from '../engine/geometry';
import type { ThemeStyle } from '../engine/themes';
import { MUTED, panelTitle, SHRINK_TO_FIT, tilePanel } from './panel';

const figure = (size: number, color?: string) => ({
  ...display(size, { lineHeight: 1.05 }),
  transform: SLANT,
  ...SHRINK_TO_FIT,
  ...(color ? { color } : {}),
});

export interface StatTileOptions {
  valueSize?: number;
  highlight?: boolean;
}

export function statTile(rect: Rect, theme: ThemeStyle, title: string, value: string, { valueSize = 46, highlight = false }: StatTileOptions = {}): CardNode {
  return tilePanel(
    rect,
    theme,
    { flexDirection: 'column', justifyContent: 'center', padding: '0 18px 4px 20px', gap: 6 },
    panelTitle(title, theme, 13),
    text({ ...figure(valueSize, highlight ? theme.accent : undefined), paddingLeft: 4 }, value.toLocaleUpperCase('fr-FR')),
  );
}

/** Chiffre clé : libellé discret, grande valeur, précision en dessous. */
export function kpi(rect: Rect, theme: ThemeStyle, title: string, value: string, detail?: string): CardNode {
  return tilePanel(
    rect,
    theme,
    { flexDirection: 'column', justifyContent: 'center', padding: '0 24px 0 22px', gap: 4 },
    panelTitle(title, theme, 14),
    text({ ...figure(48), paddingLeft: 4 }, value),
    detail !== undefined && text({ fontSize: 17, ...MUTED, ...SHRINK_TO_FIT }, detail),
  );
}
