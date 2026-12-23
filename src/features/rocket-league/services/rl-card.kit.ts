import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Renderer, type Node } from '@takumi-rs/core';

export type Style = Record<string, string | number>;

export type CardNode =
  | { type: 'container'; style: Style; children: CardNode[] }
  | { type: 'text'; text: string; style: Style }
  | { type: 'image'; src: Buffer | string; style: Style };

export const box = (style: Style, ...children: (CardNode | null | false)[]): CardNode => ({
  type: 'container',
  style: { display: 'flex', ...style },
  children: children.filter((child): child is CardNode => Boolean(child)),
});
export const text = (style: Style, content: string): CardNode => ({ type: 'text', text: content, style });
export const image = (src: Buffer | string, style: Style): CardNode => ({ type: 'image', src, style });

export const FONT_FAMILY = 'Roboto';
export const RIDGE_SKY = 'linear-gradient(135deg, #a9d8f5 0%, #d4e7f5 50%, #9fc9ec 100%)';
export const RIDGE_PANEL = 'rgba(52, 59, 71, 0.6)';
export const RIDGE_ART = 'rgba(30, 40, 55, 0.45)';
export const RIDGE_BORDER = '1.5px solid rgba(255, 255, 255, 0.18)';
export const RIDGE_BLUR = 'blur(14px)';
export const RIDGE_ACCENT = '#55CCFC';
export const TEXT = '#ffffff';
export const SOFT = 'rgba(255, 255, 255, 0.85)';
export const MUTED = 'rgba(255, 255, 255, 0.55)';
export const ONE_LINE: Style = { whiteSpace: 'nowrap', textFit: 'shrink' };
export const RADIUS = 12;

export function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export const panel: Style = { borderRadius: RADIUS, backgroundColor: RIDGE_PANEL, border: RIDGE_BORDER, backdropFilter: RIDGE_BLUR };

export function coin(size: number): CardNode {
  return box(
    {
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundImage: 'linear-gradient(135deg, #ffe08a 0%, #f2b233 100%)', border: '2px solid #b77d12',
    },
    box({ width: size * 0.45, height: size * 0.45, borderRadius: size, border: '2px solid rgba(120, 70, 0, 0.55)' }),
  );
}

export function chip(label: string, background: string, color: string, fontSize = 14): CardNode {
  return box(
    { padding: '5px 10px', borderRadius: 8, backgroundColor: background },
    text({ fontSize, fontWeight: 900, color, letterSpacing: 1 }, label),
  );
}

export function sceneNode(width: number, height: number, background: string | null, content: CardNode): CardNode {
  return box(
    { position: 'relative', width, height, fontFamily: FONT_FAMILY, backgroundImage: RIDGE_SKY },
    background ? image(background, { position: 'absolute', left: 0, top: 0, width, height, objectFit: 'cover' }) : null,
    content,
  );
}

const FONTS = [
  { weight: 400, file: 'Roboto-Regular.ttf' },
  { weight: 700, file: 'Roboto-Bold.ttf' },
  { weight: 900, file: 'Roboto-Black.ttf' },
] as const;

export const BACKGROUND_SRC = 'ridge:background';

const asset = (...parts: string[]) => path.join(process.cwd(), 'assets', ...parts);

async function createRenderer(): Promise<Renderer> {
  const renderer = new Renderer();
  for (const font of FONTS) {
    await renderer.registerFont({ name: FONT_FAMILY, weight: font.weight, data: await readFile(asset('fonts', font.file)) });
  }
  return renderer;
}

let renderer: Promise<Renderer> | null = null;
let background: Promise<Buffer | null> | null = null;

export function ridgeRenderer(): Promise<Renderer> {
  if (!renderer) {
    renderer = createRenderer();
    renderer.catch(() => (renderer = null));
  }
  return renderer;
}

export function ridgeBackground(): Promise<Buffer | null> {
  background ??= readFile(asset('cards', 'classique.svg')).catch(() => null);
  return background;
}

export async function renderCard(build: (background: string | null) => CardNode, width: number, height: number): Promise<Buffer> {
  const [instance, sky] = await Promise.all([ridgeRenderer(), ridgeBackground()]);
  const images = sky ? [{ src: BACKGROUND_SRC, data: sky }] : [];
  const png = await instance.render(build(sky ? BACKGROUND_SRC : null) as Node, { width, height, format: 'png', images });
  return Buffer.from(png);
}
