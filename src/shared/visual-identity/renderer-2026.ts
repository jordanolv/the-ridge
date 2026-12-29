import { Renderer } from '@takumi-rs/core';
import { BODY_FONT, BODY_FONT_FILES, fontPath } from './fonts';
import { readFileSync } from 'node:fs';

let renderer: Promise<Renderer> | null = null;

/** Roboto seul, comme avant la refonte : un glyphe absent ne doit pas retomber sur Anton ni sur la mono. */
async function create(): Promise<Renderer> {
  const instance = new Renderer();
  for (const { weight, file } of BODY_FONT_FILES) await instance.registerFont({ name: BODY_FONT, weight, data: readFileSync(fontPath(file)) });
  return instance;
}

export function renderer2026(): Promise<Renderer> {
  if (!renderer) {
    renderer = create();
    renderer.catch(() => (renderer = null));
  }
  return renderer;
}
