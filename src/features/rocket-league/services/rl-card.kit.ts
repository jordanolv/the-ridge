import { Renderer, type Node } from '@takumi-rs/core';
import { getBranding } from '../../../shared/config/branding';
import { BODY_FONT, ridgeFontFiles } from '../../../shared/visual-identity/fonts';
import { mountainMark, paperTexture, summitSticker, SUMMIT_STICKER_RATIO } from '../../../shared/visual-identity/marks';
import { box, display, image, ONE_LINE, SLANT, slashLabel, tag, text, type CardNode, type Child, type Style } from '../../../shared/visual-identity/nodes';
import { CREAM, INK, over, PAPER, rgba, SKY } from '../../../shared/visual-identity/palette';

export { box, display, image, ONE_LINE, rgba, SLANT, tag, text, type CardNode, type Style };

export const TEXT = INK;
export const SOFT = rgba(INK, 0.78);
export const MUTED = rgba(INK, 0.56);
export const RIDGE_ACCENT = SKY;
export const STAGE = '#17181C';
export const FRAME = rgba(INK, 0.3);

/** Sans coin arrondi, Takumi ne borne pas le dégradé de fond d'un panneau : 1 px suffit à le découper. */
export const panel: Style = { backgroundColor: over(INK, 0.04, '#F7F0E4', 0.9), border: `1px solid ${FRAME}`, borderRadius: 1 };

export function coin(size: number): CardNode {
  return box(
    {
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      backgroundImage: 'linear-gradient(135deg, #ffe08a 0%, #f2b233 100%)', border: `2px solid ${INK}`,
    },
    box({ width: size * 0.45, height: size * 0.45, borderRadius: size, border: '2px solid rgba(120, 70, 0, 0.55)' }),
  );
}

export function chip(label: string, background: string, color: string, fontSize = 14): CardNode {
  return box(
    { padding: '3px 10px', backgroundColor: background, transform: SLANT },
    text({ ...display(fontSize), color, letterSpacing: 1, whiteSpace: 'nowrap' }, label.toLocaleUpperCase('fr-FR')),
  );
}

export function highlight(label: string, fontSize: number, maxWidth: number): CardNode {
  return box(
    { backgroundColor: SKY, padding: '0 8px', maxWidth, transform: 'rotate(-1.5deg)' },
    text({ ...display(fontSize), color: INK, ...ONE_LINE, maxWidth: maxWidth - 16 }, label),
  );
}

export const HEADER_HEIGHT = 184;
const STICKER_HEIGHT = HEADER_HEIGHT + 36;
const STICKER_WIDTH = Math.round(STICKER_HEIGHT * SUMMIT_STICKER_RATIO);
const EMBLEM_SIZE = 112;

/** Portrait carré à filet bleu de la maquette du rang. */
export function emblemSquare(content: CardNode, size = EMBLEM_SIZE): CardNode {
  return box(
    { width: size, height: size, flexShrink: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderLeft: `4px solid ${SKY}`, backgroundColor: rgba(INK, 0.12) },
    content,
  );
}

/**
 * En-tête posé à même le papier, comme une bannière : libellé « / », titre géant penché suivi du point bleu,
 * sommet détouré dont la base passe sous le premier panneau.
 */
export function header(kicker: string, title: string, subtitle: string, emblem: CardNode | null, width: number): CardNode {
  const textWidth = width - STICKER_WIDTH * 0.72 - (emblem ? EMBLEM_SIZE + 26 : 0);
  return box(
    { position: 'relative', height: HEADER_HEIGHT, alignItems: 'center', gap: 26, flexShrink: 0 },
    image(summitSticker(), { position: 'absolute', right: -40, bottom: -32, width: STICKER_WIDTH, height: STICKER_HEIGHT }),
    emblem && emblemSquare(emblem),
    box(
      { flexDirection: 'column', minWidth: 0, maxWidth: textWidth, gap: 4 },
      slashLabel(kicker, { size: 18, color: MUTED }),
      box(
        { alignItems: 'flex-end', transform: SLANT, maxWidth: textWidth, paddingLeft: 6 },
        text({ ...display(88, { lineHeight: 1.02 }), color: INK, ...ONE_LINE, flexShrink: 1, minWidth: 0 }, title.toLocaleUpperCase('fr-FR')),
        text({ ...display(88, { lineHeight: 1.02 }), color: SKY, flexShrink: 0 }, '.'),
      ),
      subtitle ? text({ fontSize: 22, color: SOFT, ...ONE_LINE, maxWidth: textWidth }, subtitle) : null,
    ),
  );
}

export function footer(left: Child): CardNode {
  return box(
    { height: 76, alignItems: 'center', justifyContent: 'space-between', padding: '0 28px', backgroundColor: INK, color: CREAM, flexShrink: 0, gap: 20 },
    box({ alignItems: 'center', minWidth: 0, flexShrink: 1 }, left ?? null),
    box(
      { alignItems: 'center', gap: 12, flexShrink: 0 },
      image(mountainMark(CREAM), { width: 52, height: 27 }),
      text({ ...display(24), letterSpacing: 1.5 }, getBranding().brandName.toLocaleUpperCase('fr-FR')),
    ),
  );
}

export function sceneNode(width: number, height: number, content: CardNode): CardNode {
  return box(
    { position: 'relative', width, height, fontFamily: BODY_FONT, color: INK, backgroundColor: PAPER, overflow: 'hidden' },
    image(paperTexture(), { position: 'absolute', left: 0, top: 0, width, height, objectFit: 'cover' }),
    content,
  );
}

async function createRenderer(): Promise<Renderer> {
  const renderer = new Renderer();
  for (const font of ridgeFontFiles()) await renderer.registerFont(font);
  return renderer;
}

let renderer: Promise<Renderer> | null = null;

export function ridgeRenderer(): Promise<Renderer> {
  if (!renderer) {
    renderer = createRenderer();
    renderer.catch(() => (renderer = null));
  }
  return renderer;
}

export async function renderCard(node: CardNode, width: number, height: number): Promise<Buffer> {
  const instance = await ridgeRenderer();
  const png = await instance.render(node as Node, { width, height, format: 'png' });
  return Buffer.from(png);
}
