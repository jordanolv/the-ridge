import { Renderer, type Node } from '@takumi-rs/core';
import { getBranding } from '../../../shared/config/branding';
import { BODY_FONT, ridgeFontFiles } from '../../../shared/visual-identity/fonts';
import { feltArrow, feltRing, mountainMark, splatter, svg } from '../../../shared/visual-identity/marks';
import { box, display, image, ONE_LINE, SLANT, stuck, tag, text, type CardNode, type Child, type Style } from '../../../shared/visual-identity/nodes';
import { CREAM, INK, PAPER, rgba, SHEET, SKY } from '../../../shared/visual-identity/palette';

export { box, display, image, ONE_LINE, rgba, SLANT, tag, text, type CardNode, type Style };

export const TEXT = INK;
export const SOFT = rgba(INK, 0.78);
export const MUTED = rgba(INK, 0.56);
export const RIDGE_ACCENT = SKY;
export const STAGE = '#17181C';
export const RADIUS = 6;

export const panel: Style = { borderRadius: RADIUS, backgroundColor: SHEET, ...stuck(5) };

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
    { padding: '3px 10px', borderRadius: 4, backgroundColor: background, border: `2px solid ${INK}` },
    text({ ...display(fontSize), color, letterSpacing: 1, whiteSpace: 'nowrap' }, label.toLocaleUpperCase('fr-FR')),
  );
}

/** Pastille surlignée au feutre bleu, pour la valeur qui compte dans une ligne. */
export function highlight(label: string, fontSize: number, maxWidth: number): CardNode {
  return box(
    { backgroundColor: SKY, padding: '0 8px', maxWidth, transform: 'rotate(-1.5deg)' },
    text({ ...display(fontSize), color: INK, ...ONE_LINE, maxWidth: maxWidth - 16 }, label),
  );
}

export const HEADER_HEIGHT = 184;
const BADGE_SIZE = 168;

/**
 * En-tête posé à même le papier, comme les bannières : étiquette bleue, grand titre condensé
 * penché, et à droite un sommet (ou l'avatar) entouré au feutre.
 */
export function header(kicker: string, title: string, subtitle: string, emblem: CardNode | null, width: number): CardNode {
  const marks = svg(
    BADGE_SIZE + 90,
    BADGE_SIZE,
    `${feltRing(BADGE_SIZE / 2 + 45, BADGE_SIZE / 2, BADGE_SIZE * 0.52, BADGE_SIZE * 0.4, title.length + 3)}`
      + feltArrow([6, 34], [44, 58], 0.3, 4.5)
      + feltArrow([BADGE_SIZE + 86, BADGE_SIZE - 8], [BADGE_SIZE + 66, BADGE_SIZE - 48], 0.35, 4.5)
      + splatter(BADGE_SIZE + 72, 20, title.length, 20),
  );
  const textWidth = width - BADGE_SIZE - 120;
  return box(
    { position: 'relative', height: HEADER_HEIGHT, alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 },
    box(
      { flexDirection: 'column', minWidth: 0, maxWidth: textWidth, gap: 2 },
      tag(kicker, { size: 22 }),
      text({ ...display(84, { lineHeight: 1.05 }), color: INK, transform: SLANT, marginTop: 6, ...ONE_LINE, maxWidth: textWidth }, title),
      subtitle ? text({ fontSize: 22, color: SOFT, ...ONE_LINE, maxWidth: textWidth }, subtitle) : null,
    ),
    box(
      { position: 'relative', width: BADGE_SIZE + 90, height: BADGE_SIZE, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
      emblem ?? image(mountainMark(), { width: BADGE_SIZE * 0.86, height: BADGE_SIZE * 0.44 }),
      image(marks, { position: 'absolute', left: 0, top: 0, width: BADGE_SIZE + 90, height: BADGE_SIZE }),
    ),
  );
}

export function footer(left: Child): CardNode {
  return box(
    { height: 76, alignItems: 'center', justifyContent: 'space-between', padding: '0 28px', borderRadius: RADIUS, backgroundColor: INK, color: CREAM, flexShrink: 0, gap: 20 },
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
    {
      position: 'relative', width, height, fontFamily: BODY_FONT, color: INK, backgroundColor: PAPER,
      backgroundImage: 'radial-gradient(circle at 25% 10%, #FFF6E9 0%, rgba(255, 246, 233, 0) 60%)',
    },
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
