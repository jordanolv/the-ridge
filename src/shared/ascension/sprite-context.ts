import type { SKRSContext2D } from '@napi-rs/canvas';

export type SpriteContext = typeof globalThis extends { CanvasRenderingContext2D: { prototype: infer Context } }
  ? Context
  : SKRSContext2D;
