import { slashLabel } from '../../../../../shared/visual-identity/nodes';
import { over } from '../../../../../shared/visual-identity/palette';
import { box, rgba, type CardNode, type Child, type Style } from '../engine/elements';
import { PANEL_RADIUS, type Rect } from '../engine/geometry';
import { withoutEmojis } from '../engine/text';
import type { ThemeStyle } from '../engine/themes';
import { toneOf } from '../engine/tone';

export type { Child };

export const SHRINK_TO_FIT: Style = { whiteSpace: 'nowrap', textFit: 'shrink' };

export const MUTED: Style = { opacity: 0.62 };
export const SOFT: Style = { opacity: 0.85 };

const placed = (rect: Rect): Style => ({ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height, borderRadius: PANEL_RADIUS });

/**
 * Zone sans cadre : invisible sur le papier du thème classique, elle garde le fond du panneau
 * d'un design acheté pour que le texte posé dessus reste lisible.
 */
export function openPanel(rect: Rect, theme: ThemeStyle, style: Style, ...children: Child[]): CardNode {
  return box({ ...placed(rect), backgroundColor: rgba(theme.panelColor, theme.panelOpacity), color: toneOf(theme).ink, ...style }, ...children);
}

const TINT = 0.06;

const tinted = (theme: ThemeStyle) => over(toneOf(theme).ink, TINT, theme.panelColor, theme.panelOpacity);

/** Cadre fin teinté d'encre, comme le graphique de la maquette « nuit ». */
export function panel(rect: Rect, theme: ThemeStyle, style: Style, ...children: Child[]): CardNode {
  return openPanel(rect, theme, { backgroundColor: tinted(theme), border: `1px solid ${toneOf(theme).frame}`, ...style }, ...children);
}

/** Pavé de chiffre clé : filet bleu à gauche, sans cadre. */
export function tilePanel(rect: Rect, theme: ThemeStyle, style: Style, ...children: Child[]): CardNode {
  return openPanel(rect, theme, { backgroundColor: tinted(theme), borderLeft: `4px solid ${theme.accent}`, ...style }, ...children);
}

export function panelTitle(title: string, theme: ThemeStyle, size = 15): CardNode {
  return slashLabel(withoutEmojis(title), { size, accent: theme.accent, color: toneOf(theme).muted });
}

/** Panneau à titre : le contenu remplit ce qu'il reste sous le titre. */
export function titledPanel(rect: Rect, theme: ThemeStyle, title: string, ...children: Child[]): CardNode {
  return panel(
    rect,
    theme,
    { flexDirection: 'column', padding: '18px 26px 20px', gap: 14 },
    panelTitle(title, theme),
    box({ flexDirection: 'column', flexGrow: 1, minHeight: 0 }, ...children),
  );
}
