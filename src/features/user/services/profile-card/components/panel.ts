import { stuck, tag } from '../../../../../shared/visual-identity/nodes';
import { box, rgba, type CardNode, type Child, type Style } from '../engine/elements';
import { PANEL_RADIUS, type Rect } from '../engine/geometry';
import { withoutEmojis } from '../engine/text';
import type { ThemeStyle } from '../engine/themes';
import { toneOf } from '../engine/tone';

export type { Child };

export const SHRINK_TO_FIT: Style = { whiteSpace: 'nowrap', textFit: 'shrink' };

export const MUTED: Style = { opacity: 0.6 };
export const SOFT: Style = { opacity: 0.85 };

export function panel(rect: Rect, theme: ThemeStyle, style: Style, ...children: Child[]): CardNode {
  return box(
    {
      position: 'absolute',
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
      borderRadius: PANEL_RADIUS,
      backgroundColor: rgba(theme.panelColor, theme.panelOpacity),
      color: toneOf(theme).ink,
      ...stuck(5),
      ...style,
    },
    ...children,
  );
}

export function titleTag(title: string, theme: ThemeStyle, size = 21): CardNode {
  return tag(withoutEmojis(title), { size, tilt: -2, background: theme.accent, color: toneOf(theme).onAccent });
}

/** Panneau à titre : le contenu remplit ce qu'il reste sous le titre. */
export function titledPanel(rect: Rect, theme: ThemeStyle, title: string, ...children: Child[]): CardNode {
  return panel(
    rect,
    theme,
    { flexDirection: 'column', padding: '20px 28px 22px', gap: 14 },
    titleTag(title, theme),
    box({ flexDirection: 'column', flexGrow: 1, minHeight: 0 }, ...children),
  );
}
