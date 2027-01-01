import { createCanvas } from '@napi-rs/canvas';
import { BUST_SIZE, drawClimberBust } from './climber-bust';
import type { ClimberLook } from './skins';

export function renderClimberBust(look: ClimberLook): Buffer {
  const canvas = createCanvas(BUST_SIZE, BUST_SIZE);
  drawClimberBust(canvas.getContext('2d'), look);
  return canvas.toBuffer('image/png');
}
