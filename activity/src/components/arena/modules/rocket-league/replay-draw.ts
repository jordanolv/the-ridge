import { GOAL_STYLE_LABELS } from '../../../../../../src/features/arena/modules/rocket-league/engine/commentary';
import { FIELD } from '../../../../../../src/features/arena/modules/rocket-league/engine/match-engine';
import { dominantStat, STAT_LABELS } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.rules';
import type { KickoffEvent, KickoffSide } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { PilotView } from './pilot';
import { carShape, WHEEL_SIZE } from './car-models';
import { frameAt, type CarState, type FrameState, type PreparedReplay } from './replay-model';

const MARGIN_X = 6;
const MARGIN_Y = 3;
export const WORLD_WIDTH = FIELD.halfLength * 2 + MARGIN_X * 2;
export const WORLD_HEIGHT = FIELD.halfWidth * 2 + MARGIN_Y * 2;
const CAR_LENGTH = 7;
const BALL_RADIUS = 1.8;
const GOAL_DEPTH = 4;
const TRAIL_STEPS = 5;

export interface DrawContext {
  ctx: CanvasRenderingContext2D;
  scale: number;
  prepared: PreparedReplay;
  players: Record<KickoffSide, PilotView>;
}

const toX = (scale: number, x: number) => (x + FIELD.halfLength + MARGIN_X) * scale;
const toY = (scale: number, y: number) => (y + FIELD.halfWidth + MARGIN_Y) * scale;

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawField({ ctx, scale, players }: DrawContext) {
  const left = toX(scale, -FIELD.halfLength);
  const top = toY(scale, -FIELD.halfWidth);
  const width = FIELD.halfLength * 2 * scale;
  const height = FIELD.halfWidth * 2 * scale;
  const goalTop = toY(scale, -FIELD.goalHalfWidth);
  const goalHeight = FIELD.goalHalfWidth * 2 * scale;

  ctx.fillStyle = '#060b18';
  ctx.fillRect(0, 0, WORLD_WIDTH * scale, WORLD_HEIGHT * scale);

  for (const [side, x] of [['a', left - GOAL_DEPTH * scale], ['b', left + width]] as const) {
    ctx.fillStyle = `${players[side].car.primary}55`;
    roundedRect(ctx, x, goalTop, GOAL_DEPTH * scale, goalHeight, 3 * scale);
    ctx.fill();
  }

  ctx.save();
  roundedRect(ctx, left, top, width, height, 8 * scale);
  ctx.clip();
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#0d3b3a' : '#0b3433';
    ctx.fillRect(left + (width / stripes) * i, top, width / stripes + 1, height);
  }
  const glow = ctx.createRadialGradient(toX(scale, 0), toY(scale, 0), 0, toX(scale, 0), toY(scale, 0), width * 0.6);
  glow.addColorStop(0, 'rgba(103,232,249,0.08)');
  glow.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = glow;
  ctx.fillRect(left, top, width, height);
  for (const [side, x] of [['a', left], ['b', left + width]] as const) {
    const tint = ctx.createLinearGradient(x, 0, x + (side === 'a' ? 1 : -1) * width * 0.25, 0);
    tint.addColorStop(0, `${players[side].car.primary}30`);
    tint.addColorStop(1, `${players[side].car.primary}00`);
    ctx.fillStyle = tint;
    ctx.fillRect(left, top, width, height);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(1, 0.35 * scale);
  roundedRect(ctx, left, top, width, height, 8 * scale);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toX(scale, 0), top);
  ctx.lineTo(toX(scale, 0), top + height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(toX(scale, 0), toY(scale, 0), 9 * scale, 0, Math.PI * 2);
  ctx.stroke();
  for (const direction of [-1, 1]) {
    const lineX = toX(scale, direction * FIELD.halfLength);
    const boxX = toX(scale, direction * (FIELD.halfLength - 10));
    ctx.beginPath();
    ctx.moveTo(lineX, toY(scale, -16));
    ctx.lineTo(boxX, toY(scale, -16));
    ctx.lineTo(boxX, toY(scale, 16));
    ctx.lineTo(lineX, toY(scale, 16));
    ctx.stroke();
  }
}

function drawCar({ ctx, scale }: DrawContext, player: PilotView, car: CarState, alpha = 1) {
  const shape = carShape(player.car.body);
  const unit = (CAR_LENGTH / 100) * scale;
  const [wheelLength, wheelWidth] = WHEEL_SIZE;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(toX(scale, car.x), toY(scale, car.y));
  ctx.rotate(car.heading);
  ctx.scale(unit, unit);
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#0b1120';
  for (const [x, y] of shape.wheels) ctx.fillRect(x - wheelLength / 2, y - wheelWidth / 2, wheelLength, wheelWidth);
  ctx.fillStyle = player.car.primary;
  ctx.fill(new Path2D(shape.hull));
  ctx.shadowBlur = 0;
  ctx.fillStyle = player.car.accent;
  ctx.fill(new Path2D(shape.stripe));
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fill(new Path2D(shape.canopy));
  ctx.restore();
}

function drawTrail(draw: DrawContext, side: KickoffSide, t: number, current: FrameState) {
  const { ctx, scale, prepared, players } = draw;
  const previous = frameAt(prepared, Math.max(0, t - 0.3)).cars[side];
  const speed = Math.hypot(current.cars[side].x - previous.x, current.cars[side].y - previous.y) / 0.3;
  if (speed < 14 || !current.cars[side].visible) return;
  for (let step = 1; step <= TRAIL_STEPS; step++) {
    const past = frameAt(prepared, Math.max(0, t - step * 0.05)).cars[side];
    const back = (CAR_LENGTH / 2) * scale;
    ctx.fillStyle = players[side].car.accent;
    ctx.globalAlpha = 0.35 * (1 - step / (TRAIL_STEPS + 1));
    ctx.beginPath();
    ctx.arc(toX(scale, past.x) - Math.cos(past.heading) * back, toY(scale, past.y) - Math.sin(past.heading) * back, (0.9 - step * 0.1) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBall({ ctx, scale }: DrawContext, [x, y, height]: FrameState['ball']) {
  const lift = height * 0.35 * scale;
  const radius = (BALL_RADIUS + height * 0.04) * scale;
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.15, 0.45 - height * 0.02)})`;
  ctx.beginPath();
  ctx.ellipse(toX(scale, x), toY(scale, y), BALL_RADIUS * scale, BALL_RADIUS * 0.7 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  const gradient = ctx.createRadialGradient(toX(scale, x) - radius * 0.3, toY(scale, y) - lift - radius * 0.3, radius * 0.1, toX(scale, x), toY(scale, y) - lift, radius);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(1, '#94a3b8');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(toX(scale, x), toY(scale, y) - lift, radius, 0, Math.PI * 2);
  ctx.fill();
}

function banner(ctx: CanvasRenderingContext2D, scale: number, title: string, subtitle: string, color: string, progress: number) {
  const pop = Math.min(1, progress * 5);
  const fade = progress > 0.8 ? (1 - progress) * 5 : 1;
  const centerX = (WORLD_WIDTH / 2) * scale;
  const centerY = (WORLD_HEIGHT / 2) * scale;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, centerY - 11 * scale, WORLD_WIDTH * scale, 22 * scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(9 * scale * (0.7 + 0.3 * pop))}px Inter Variable, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 24;
  ctx.fillText(title, centerX, centerY - 2.5 * scale);
  ctx.shadowBlur = 0;
  ctx.font = `700 ${Math.round(3 * scale)}px Inter Variable, system-ui, sans-serif`;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(subtitle, centerX, centerY + 5.5 * scale);
  ctx.restore();
}

function floatingText(ctx: CanvasRenderingContext2D, scale: number, x: number, y: number, text: string, color: string, progress: number) {
  ctx.save();
  ctx.globalAlpha = 1 - progress;
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.round(3.4 * scale)}px Inter Variable, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 8;
  ctx.fillText(text, toX(scale, x), toY(scale, y) - (3 + progress * 6) * scale);
  ctx.restore();
}

const EFFECT_DURATION: Partial<Record<KickoffEvent['kind'], number>> = { goal: 2.8, demo: 1.3, save: 1.1, overtime: 2.5, kickoff: 1 };

function drawEffects(draw: DrawContext, t: number) {
  const { ctx, scale, prepared, players } = draw;
  for (const event of prepared.replay.events) {
    const duration = EFFECT_DURATION[event.kind];
    if (!duration || t < event.t || t > event.t + duration) continue;
    const progress = (t - event.t) / duration;
    const actor = event.side ? players[event.side] : null;

    if (event.kind === 'goal' && actor && event.style) {
      const celebration = STAT_LABELS[dominantStat(actor.stats)].emoji;
      banner(ctx, scale, '⚽ GOAL!', `${celebration} ${actor.name} · ${GOAL_STYLE_LABELS[event.style]}`, actor.car.primary, progress);
    } else if (event.kind === 'overtime') {
      banner(ctx, scale, 'PROLONGATION', 'But en or', '#facc15', progress);
    } else if (event.kind === 'demo' && event.side) {
      const victim = event.side === 'a' ? 'b' : 'a';
      const at = frameAt(prepared, Math.max(0, event.t - 0.05)).cars[victim];
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 0.8 * scale;
      ctx.beginPath();
      ctx.arc(toX(scale, at.x), toY(scale, at.y), (2 + progress * 9) * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      floatingText(ctx, scale, at.x, at.y, '💥 BOOM!', '#fdba74', progress);
    } else if (event.kind === 'save' && event.side) {
      const keeper = frameAt(prepared, event.t).cars[event.side];
      floatingText(ctx, scale, keeper.x, keeper.y, '🧤 ARRÊT !', '#a5f3fc', progress);
    } else if (event.kind === 'kickoff' && event.side) {
      floatingText(ctx, scale, 0, 0, 'KICKOFF', '#e2e8f0', progress);
    }
  }
}

export function drawReplay(draw: DrawContext, t: number) {
  const frame = frameAt(draw.prepared, t);
  drawField(draw);
  for (const side of ['a', 'b'] as const) drawTrail(draw, side, t, frame);
  for (const side of ['a', 'b'] as const) {
    if (frame.cars[side].visible) drawCar(draw, draw.players[side], frame.cars[side]);
  }
  drawBall(draw, frame.ball);
  drawEffects(draw, t);
}
