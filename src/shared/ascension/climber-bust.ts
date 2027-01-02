import { drawClimberFront } from './climber-sprite';
import type { ClimberLook } from './skins';
import type { SpriteContext } from './sprite-context';

export const BUST_SIZE = 128;

export function drawClimberBust(ctx: SpriteContext, look: ClimberLook): void {
  // Bonnet jusqu’à y = -5, épaules à 14, mains à 28 et hanches à 30.
  const scale = BUST_SIZE / 30;
  ctx.clearRect(0, 0, BUST_SIZE, BUST_SIZE);
  ctx.save();
  ctx.translate(BUST_SIZE / 2, 6 * scale);
  ctx.scale(scale, scale);
  drawClimberFront(ctx, look, 1);
  ctx.restore();
}
