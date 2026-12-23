import { WALL_WIDTH } from '../../../../../src/features/ascension/game/constants';

const ANCHOR = 0.62;

export interface View {
  width: number;
  height: number;
  scale: number;
  camY: number;
  originX: number;
}

/** Assez large pour voir la paroi et un peu de vide de chaque côté, assez près pour lire les prises. */
export function fitScale(width: number, height: number): number {
  return Math.max(0.78, Math.min(2.4, Math.min(width / (WALL_WIDTH + 90), height / 600)));
}

export function makeView(width: number, height: number, camY: number): View {
  const scale = fitScale(width, height);
  return { width, height, scale, camY, originX: width / 2 - (WALL_WIDTH / 2) * scale };
}

export const sx = (view: View, x: number) => view.originX + x * view.scale;
export const sy = (view: View, y: number) => view.height * ANCHOR - (y - view.camY) * view.scale;

export const visibleTop = (view: View) => view.camY + (view.height * ANCHOR) / view.scale;
export const visibleBottom = (view: View) => view.camY - (view.height * (1 - ANCHOR)) / view.scale;
