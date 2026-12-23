import { WALL_WIDTH } from '../../../../../src/features/ascension/game/constants';

export interface View {
  width: number;
  height: number;
  scale: number;
  camY: number;
  originX: number;
  /** Hauteur d'écran (fraction) où se place le grimpeur ; plus haut en portrait, au-dessus des pouces. */
  anchor: number;
}

/** Assez large pour voir la paroi et un peu de vide de chaque côté, assez près pour lire les prises. */
export function fitScale(width: number, height: number): number {
  return Math.max(0.78, Math.min(2.4, Math.min(width / (WALL_WIDTH + 90), height / 600)));
}

export function makeView(width: number, height: number, camY: number): View {
  const scale = fitScale(width, height);
  const portrait = height > width * 1.2;
  return { width, height, scale, camY, originX: width / 2 - (WALL_WIDTH / 2) * scale, anchor: portrait ? 0.5 : 0.62 };
}

/** Caméra la plus basse : le pied de la voie reste au-dessus des commandes tactiles en portrait. */
export function lowestCamera(width: number, height: number): number {
  const view = makeView(width, height, 0);
  const ground = height * (view.anchor === 0.5 ? 0.74 : 0.9);
  return (height * view.anchor - ground) / view.scale;
}

export const sx = (view: View, x: number) => view.originX + x * view.scale;
export const sy = (view: View, y: number) => view.height * view.anchor - (y - view.camY) * view.scale;

export const visibleTop = (view: View) => view.camY + (view.height * view.anchor) / view.scale;
export const visibleBottom = (view: View) => view.camY - (view.height * (1 - view.anchor)) / view.scale;
