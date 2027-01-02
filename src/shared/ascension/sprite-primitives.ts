import type { SpriteContext } from './sprite-context';

export type Point = [number, number];

export interface OutfitBackPose {
  shoulderY: number;
  hipY: number;
  headY: number;
  handL: Point;
  handR: Point;
  footL: Point;
  footR: Point;
  legBend: number;
  time: number;
  airborne: boolean;
}

export function roundRect(ctx: SpriteContext, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function dot(ctx: SpriteContext, [x, y]: Point, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function segment(ctx: SpriteContext, a: Point, b: Point, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

export function kneeFor(from: Point, to: Point, bend: number): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return [(from[0] + to[0]) / 2 - dy * bend, (from[1] + to[1]) / 2 + dx * bend];
}
