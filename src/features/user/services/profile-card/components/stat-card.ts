import { display } from '../../../../../shared/visual-identity/nodes';
import { iconSrc, type IconName } from '../engine/assets';
import { box, image, text, type CardNode } from '../engine/elements';
import type { Rect } from '../engine/geometry';
import { withoutEmojis } from '../engine/text';
import type { ThemeStyle } from '../engine/themes';
import { MUTED, panel, SHRINK_TO_FIT } from './panel';

export const overline = (content: string, size = 18) =>
  text({ ...display(size), ...MUTED, letterSpacing: 1, whiteSpace: 'nowrap' }, withoutEmojis(content).toLocaleUpperCase('fr-FR'));

export function statCard(rect: Rect, theme: ThemeStyle, icon: IconName, title: string, value: string, valueSize: number): CardNode {
  return panel(
    rect,
    theme,
    { alignItems: 'center', padding: '0 18px 0 26px', gap: 18 },
    box({ width: 48, flexShrink: 0, justifyContent: 'center' }, image(iconSrc(icon), { maxWidth: 48, maxHeight: 48 })),
    box(
      { flexDirection: 'column', minWidth: 0, flexGrow: 1 },
      overline(title, 17),
      text({ ...display(valueSize + 6, { lineHeight: 1.05 }), ...SHRINK_TO_FIT }, value),
    ),
  );
}

/** Chiffre clé : libellé discret, grande valeur, précision en dessous. */
export function kpi(rect: Rect, theme: ThemeStyle, title: string, value: string, detail?: string): CardNode {
  return panel(
    rect,
    theme,
    { flexDirection: 'column', justifyContent: 'center', padding: '0 26px', gap: 2 },
    overline(title, 18),
    text({ ...display(48, { lineHeight: 1.08 }), ...SHRINK_TO_FIT }, value),
    detail !== undefined && text({ fontSize: 17, ...MUTED, ...SHRINK_TO_FIT }, detail),
  );
}
