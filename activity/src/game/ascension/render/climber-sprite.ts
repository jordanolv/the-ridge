import type { ClimberLook } from '../../../../../src/features/ascension/characters';

export type PoseKind = 'hang' | 'reach' | 'stand' | 'walk' | 'air' | 'summit';

export interface Pose {
  kind: PoseKind;
  time: number;
  /** Direction et avancée du geste en cours (prise visée), de 0 à 1. */
  reach?: { dx: number; dy: number; progress: number };
  facing: -1 | 1;
  tools: boolean;
  vx?: number;
  wind?: number;
}

type Point = [number, number];

function limb(ctx: CanvasRenderingContext2D, from: Point, to: Point, bend: number, width: number, color: string): Point {
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const knee: Point = [mx - dy * bend, my + dx * bend];
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(knee[0], knee[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.stroke();
  return knee;
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function alpineBeacon(ctx: CanvasRenderingContext2D, look: ClimberLook, y: number, time: number): void {
  if (!look.beacon) return;
  ctx.save();
  ctx.translate(0, y);
  ctx.strokeStyle = look.headColor;
  ctx.lineWidth = 0.65;
  ctx.fillStyle = '#14253c';
  roundRect(ctx, -3.8, -2.8, 7.6, 5.6, 1.4);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = look.accent;
  ctx.lineWidth = 0.9;
  ctx.shadowColor = look.accent;
  ctx.shadowBlur = 3 + Math.sin(time * 3);
  ctx.beginPath();
  ctx.moveTo(-2.6, 1);
  ctx.lineTo(-0.7, -1.3);
  ctx.lineTo(0.5, 0.25);
  ctx.lineTo(1.5, -0.75);
  ctx.lineTo(2.6, 1);
  ctx.stroke();
  ctx.restore();
}

function iceAxe(ctx: CanvasRenderingContext2D, [x, y]: Point, side: -1 | 1): void {
  ctx.strokeStyle = '#2a2f3d';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + side * 0.5, y - 7);
  ctx.stroke();
  ctx.strokeStyle = '#d7dde8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - side * 3, y - 7);
  ctx.lineTo(x + side * 4, y - 6);
  ctx.stroke();
}

function headwear(ctx: CanvasRenderingContext2D, look: ClimberLook, cx: number, cy: number, r: number, time: number, wind: number): void {
  ctx.fillStyle = look.headColor;
  if (look.headwear === 'helmet') {
    ctx.beginPath();
    ctx.arc(cx, cy - 0.5, r + 1.2, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx - r - 1.8, cy - 0.8, (r + 1.8) * 2, 1.8);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(cx - 1.5, cy - r * 0.55, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  } else if (look.headwear === 'beanie') {
    ctx.beginPath();
    ctx.arc(cx, cy, r + 0.8, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx - r - 1, cy - 1, (r + 1) * 2, 2.6);
    dot(ctx, [cx + Math.sin(time * 3) * 0.6 + wind * 1.5, cy - r - 2.2], 2.2, look.accent);
  } else if (look.headwear === 'hood') {
    ctx.beginPath();
    ctx.arc(cx, cy + 0.5, r + 1.8, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy - 0.3, r + 0.6, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx - 1, cy - 1.4, r + 5, 1.8);
  }
}

/** Repère local : mains en (0, 0), y vers le bas (repère écran, inverse du moteur). */
export function drawClimberBack(ctx: CanvasRenderingContext2D, look: ClimberLook, pose: Pose): void {
  const { time, tools } = pose;
  const wind = pose.wind ?? 0;
  const breathe = Math.sin(time * 2.2) * 0.6;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let handL: Point = [-6, 0];
  let handR: Point = [6, 0];
  let shoulderY = 12 + breathe * 0.3;
  let hipY = 29;
  let footL: Point = [-7, 46];
  let footR: Point = [7, 45];
  let headY = 6;
  let tilt = 0;
  let legBend = 0.35;

  switch (pose.kind) {
    case 'reach': {
      const { dx, dy, progress } = pose.reach!;
      const lead = dx < 0 ? 'L' : 'R';
      const p = Math.sin(Math.min(1, progress) * Math.PI);
      const offset: Point = [-dx * 10 * (1 - progress), dy * 10 * (1 - progress)];
      handL = lead === 'L' ? [-6 + dx * 3 * p, -dy * 4 * p] : [-6 + offset[0], offset[1]];
      handR = lead === 'R' ? [6 + dx * 3 * p, -dy * 4 * p] : [6 + offset[0], offset[1]];
      footL = [-7, 46 - (lead === 'L' ? 6 * p : 0)];
      footR = [7, 45 - (lead === 'R' ? 6 * p : 0)];
      tilt = dx * 0.06 * p;
      break;
    }
    case 'stand':
    case 'walk': {
      const step = pose.kind === 'walk' ? Math.sin(time * 11) : 0;
      const chalk = pose.kind === 'stand' ? Math.max(0, Math.sin(time * 0.9) - 0.82) * 5.5 : 0;
      shoulderY = 14 + breathe * 0.4;
      hipY = 30;
      headY = 7 + breathe * 0.2;
      handL = [-10, 27 - step * 2];
      handR = chalk > 0 ? [3, 30 - chalk * 2] : [10, 27 + step * 2];
      footL = [-4 + step * 3, 44];
      footR = [4 - step * 3, 44];
      legBend = 0.08;
      break;
    }
    case 'summit': {
      const wave = Math.sin(time * 6) * 2;
      shoulderY = 14;
      hipY = 30;
      headY = 7;
      handL = [-12, -1 + wave];
      handR = [12, -1 - wave];
      footL = [-5, 44];
      footR = [5, 44];
      legBend = 0.05;
      break;
    }
    case 'air': {
      const vx = pose.vx ?? 0;
      tilt = Math.max(-0.35, Math.min(0.35, vx / 900));
      handL = [-7, -2];
      handR = [7, -2];
      footL = [-5, 47 + Math.sin(time * 9) * 1.5];
      footR = [5, 46 - Math.sin(time * 9) * 1.5];
      legBend = 0.15;
      break;
    }
    default:
      break;
  }

  ctx.translate(0, hipY);
  ctx.rotate(tilt);
  ctx.translate(0, -hipY);

  const pants = look.pants;
  const hipL: Point = [-3.5, hipY];
  const hipR: Point = [3.5, hipY];
  limb(ctx, hipL, footL, legBend, 4.4, pants);
  limb(ctx, hipR, footR, -legBend, 4.4, pants);
  dot(ctx, footL, 2.6, look.boots);
  dot(ctx, footR, 2.6, look.boots);

  const shoulderL: Point = [-6.5, shoulderY];
  const shoulderR: Point = [6.5, shoulderY];
  limb(ctx, shoulderL, handL, -0.12, 3.8, look.jacketShade);
  limb(ctx, shoulderR, handR, 0.12, 3.8, look.jacketShade);

  ctx.fillStyle = look.jacket;
  roundRect(ctx, -8, shoulderY - 3, 16, hipY - shoulderY + 4, 5);
  ctx.fill();
  ctx.fillStyle = look.jacketShade;
  ctx.fillRect(-8, hipY - 2.5, 16, 2.5);

  ctx.fillStyle = look.pack;
  roundRect(ctx, -5.8, shoulderY - 1, 11.6, 13, 3);
  ctx.fill();
  ctx.strokeStyle = look.rope;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, shoulderY + 2, 4.6, 2.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(-5.8, shoulderY + 8, 11.6, 1.4);
  alpineBeacon(ctx, look, shoulderY + 7, time);

  ctx.fillStyle = '#1f2230';
  ctx.fillRect(-8, hipY - 0.5, 16, 2);
  dot(ctx, [3.5, hipY + 2.5], 2, look.accent);

  if (look.accessory === 'scarf') {
    ctx.strokeStyle = look.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-4, shoulderY - 2);
    ctx.lineTo(4, shoulderY - 2);
    ctx.moveTo(2, shoulderY - 2);
    ctx.quadraticCurveTo(6 + wind * 6, shoulderY + 1, 9 + wind * 10 + Math.sin(time * 8) * 1.5, shoulderY + 3);
    ctx.stroke();
  }

  dot(ctx, [0, headY], 5.2, look.hair);
  headwear(ctx, look, 0, headY, 5.2, time, wind);
  if (look.accessory === 'goggles') {
    ctx.strokeStyle = '#1b1d29';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-5.4, headY + 0.8);
    ctx.lineTo(5.4, headY + 0.8);
    ctx.stroke();
  }

  dot(ctx, handL, 2.1, look.skin);
  dot(ctx, handR, 2.1, look.skin);
  if (tools && (pose.kind === 'hang' || pose.kind === 'reach')) {
    iceAxe(ctx, handL, -1);
    iceAxe(ctx, handR, 1);
  }
  ctx.restore();
}

export function drawClimberFront(ctx: CanvasRenderingContext2D, look: ClimberLook, time: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const breathe = Math.sin(time * 2.1) * 0.6;
  const look2 = Math.sin(time * 0.7) > 0.6 ? 1.2 : Math.sin(time * 0.7) < -0.7 ? -1.2 : 0;
  const blink = (time % 3.7) < 0.12;
  const chalk = Math.max(0, Math.sin(time * 1.1 + 1) - 0.75) * 4;

  const shoulderY = 14 + breathe * 0.3;
  const hipY = 30;
  limb(ctx, [-3.5, hipY], [-5, 46], 0.06, 4.6, look.pants);
  limb(ctx, [3.5, hipY], [5, 46], -0.06, 4.6, look.pants);
  ctx.fillStyle = look.boots;
  roundRect(ctx, -8.5, 44.5, 6.5, 3.5, 1.5);
  ctx.fill();
  roundRect(ctx, 2, 44.5, 6.5, 3.5, 1.5);
  ctx.fill();

  ctx.fillStyle = look.pack;
  roundRect(ctx, -9.5, shoulderY - 2, 19, 15, 4);
  ctx.fill();

  ctx.fillStyle = look.jacket;
  roundRect(ctx, -8, shoulderY - 3, 16, hipY - shoulderY + 4, 5);
  ctx.fill();
  ctx.strokeStyle = look.jacketShade;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, shoulderY - 2);
  ctx.lineTo(0, hipY);
  ctx.stroke();
  ctx.strokeStyle = look.pack;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5, shoulderY - 2);
  ctx.lineTo(-4.5, hipY - 6);
  ctx.moveTo(5, shoulderY - 2);
  ctx.lineTo(4.5, hipY - 6);
  ctx.stroke();
  ctx.fillStyle = '#1f2230';
  ctx.fillRect(-8, hipY - 1, 16, 2.2);
  alpineBeacon(ctx, look, shoulderY + 5.5, time);
  ctx.strokeStyle = look.rope;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(8.5, hipY - 1, 2.4, 3.6, 0.3, 0, Math.PI * 2);
  ctx.stroke();
  dot(ctx, [-5.5, hipY + 2.5], 2.2, look.accent);

  limb(ctx, [-7, shoulderY], [-10, hipY - 2], 0.12, 3.8, look.jacketShade);
  const handR: Point = chalk > 0 ? [-5 + chalk * 0.2, hipY + 1 - chalk] : [10, hipY - 2];
  limb(ctx, [7, shoulderY], handR, chalk > 0 ? -0.35 : -0.12, 3.8, look.jacketShade);
  dot(ctx, [-10, hipY - 2], 2.1, look.skin);
  dot(ctx, handR, 2.1, look.skin);
  if (chalk > 0.6) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 4; i++) dot(ctx, [handR[0] + Math.sin(i * 2.1 + time * 9) * 3, handR[1] - 2 - i * 1.6], 0.9, 'rgba(255,255,255,0.6)');
  }

  const headY = 6 + breathe * 0.2;
  if (look.accessory === 'scarf') {
    ctx.fillStyle = look.accent;
    roundRect(ctx, -5.5, shoulderY - 4.5, 11, 3.4, 1.5);
    ctx.fill();
    ctx.fillRect(2, shoulderY - 2, 2.6, 7 + Math.sin(time * 3));
  }
  dot(ctx, [0, headY], 5.4, look.skin);
  if (look.accessory === 'beard') {
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.arc(0, headY + 1.2, 4.6, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.arc(0, headY - 0.6, 5.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  const eyeY = headY + 0.4;
  ctx.fillStyle = '#1a1b26';
  if (blink) {
    ctx.fillRect(-2.6 + look2 * 0.6, eyeY, 1.6, 0.5);
    ctx.fillRect(1.1 + look2 * 0.6, eyeY, 1.6, 0.5);
  } else {
    dot(ctx, [-1.8 + look2 * 0.6, eyeY], 0.85, '#1a1b26');
    dot(ctx, [1.9 + look2 * 0.6, eyeY], 0.85, '#1a1b26');
  }
  ctx.fillStyle = 'rgba(230,110,110,0.35)';
  dot(ctx, [-3.2, headY + 2], 1, 'rgba(230,110,110,0.35)');
  dot(ctx, [3.3, headY + 2], 1, 'rgba(230,110,110,0.35)');
  headwear(ctx, look, 0, headY - 1.2, 5.4, time, 0);
  if (look.accessory === 'goggles') {
    ctx.fillStyle = '#1b1d29';
    roundRect(ctx, -4.8, headY - 4.4, 9.6, 2.8, 1.2);
    ctx.fill();
    ctx.fillStyle = look.accent;
    roundRect(ctx, -4, headY - 4, 3.4, 2, 0.8);
    ctx.fill();
    roundRect(ctx, 0.6, headY - 4, 3.4, 2, 0.8);
    ctx.fill();
  }
  ctx.restore();
}
