import { BODY_FONT, DISPLAY_FONT } from './fonts';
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

/** Titres et chiffres : la condensée des bannières, Roboto en secours pour les glyphes qu'elle n'a pas. */
export function display(fontSize: number, extra: Style = {}): Style {
  return { fontFamily: `${DISPLAY_FONT}, ${BODY_FONT}`, fontWeight: 400, fontSize, lineHeight: 1.12, ...extra };
}

export const SLANT = 'skewX(-8deg)';

/** Bord net et ombre décalée sans flou : l'effet papier découpé et collé des bannières. */
export function stuck(depth = 5, ink = INK, width = 2): Style {
  return { border: `${width}px solid ${ink}`, boxShadow: `${depth}px ${depth}px 0 ${ink}` };
}

export interface TagOptions {
  size?: number;
  tilt?: number;
  background?: string;
  color?: string;
}

/** Étiquette bleue inclinée au-dessus des grands titres, comme « DE LA SEMAINE » sur les bannières. */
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
