import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from './fonts';
import { INK, SKY } from './palette';

export type Style = Record<string, string | number>;

export type CardNode =
  | { type: 'container'; style: Style; children: CardNode[] }
  | { type: 'text'; text: string; style: Style }
  | { type: 'image'; src: string | Buffer; style: Style };

export type Child = CardNode | null | false | undefined;

export function box(style: Style, ...children: Child[]): CardNode {
  return {
    type: 'container',
    style: { display: 'flex', ...style },
    children: children.filter((c): c is CardNode => Boolean(c)),
  };
}

export function text(style: Style, content: string): CardNode {
  return { type: 'text', text: content, style };
}

export function image(src: string | Buffer, style: Style): CardNode {
  return { type: 'image', src, style };
}

export const ONE_LINE: Style = { whiteSpace: 'nowrap', textFit: 'shrink' };

export function display(fontSize: number, extra: Style = {}): Style {
  return { fontFamily: `${DISPLAY_FONT}, ${BODY_FONT}`, fontWeight: 400, fontSize, lineHeight: 1.12, ...extra };
}

export const SLANT = 'skewX(-8deg)';

export const MONO_TRACKING = 0.14;

export function mono(fontSize: number, extra: Style = {}): Style {
  return { fontFamily: `${MONO_FONT}, ${BODY_FONT}`, fontWeight: 400, fontSize, lineHeight: 1.2, letterSpacing: fontSize * MONO_TRACKING, ...extra };
}

export interface SlashLabelOptions {
  size?: number;
  accent?: string;
  color?: string;
}

/** Libellé des cartes « nuit » : capitales espacées en mono, précédées d'une barre oblique bleue. */
export function slashLabel(label: string, { size = 15, accent = SKY, color }: SlashLabelOptions = {}): CardNode {
  return box(
    { alignItems: 'baseline', flexShrink: 0, minWidth: 0, ...(color ? { color } : {}) },
    text({ ...mono(size), color: accent, marginRight: Math.round(size * 0.45) }, '/'),
    text({ ...mono(size), whiteSpace: 'nowrap', textFit: 'shrink', minWidth: 0 }, label.toLocaleUpperCase('fr-FR')),
  );
}

export function stuck(depth = 5, ink = INK, width = 2): Style {
  return { border: `${width}px solid ${ink}`, boxShadow: `${depth}px ${depth}px 0 ${ink}` };
}

export interface TagOptions {
  size?: number;
  tilt?: number;
  background?: string;
  color?: string;
}

export function tag(label: string, { size = 22, tilt = -3, background = SKY, color = INK }: TagOptions = {}): CardNode {
  return box(
    {
      alignSelf: 'flex-start',
      flexShrink: 0,
      padding: `${Math.round(size * 0.08)}px ${Math.round(size * 0.45)}px`,
      backgroundColor: background,
      transform: `rotate(${tilt}deg)`,
      ...stuck(Math.max(2, Math.round(size / 7)), INK, 0),
    },
    text({ ...display(size), color, whiteSpace: 'nowrap', letterSpacing: 0.5 }, label.toLocaleUpperCase('fr-FR')),
  );
}
