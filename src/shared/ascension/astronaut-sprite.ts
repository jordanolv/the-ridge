import type { SpriteContext } from './sprite-context';
import { dot, kneeFor, roundRect, segment, type OutfitBackPose, type Point } from './sprite-primitives';

const SUIT = '#f1f5fa';
const SUIT_HI = '#ffffff';
const SUIT_SH = '#c8d3e2';
const SUIT_DK = '#8d9cb2';
const JOINT = '#5b687c';
const JOINT_DK = '#364152';
const RING = '#3e4c61';
const RING_HI = '#8a9bb3';
const ORANGE = '#ea580c';
const BLUE = '#2563eb';
const BOOT_SOLE = '#27303f';
const VISOR_MID = '#f59e0b';
const VISOR_BOT = '#92400e';
const OUTLINE = '#475569';

function rotatedLimb(ctx: SpriteContext, a: Point, b: Point, w: number, hRatio: number, highlight: string | null, stripe: string | null, r: number): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const plen = Math.hypot(dx, dy) * hRatio;
  ctx.save();
  ctx.translate(a[0] + dx * 0.5, a[1] + dy * 0.5);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = SUIT;
  roundRect(ctx, -plen / 2, -w / 2, plen, w, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(71,85,105,0.45)';
  ctx.lineWidth = 0.35;
  ctx.stroke();
  if (highlight) {
    ctx.fillStyle = highlight;
    ctx.fillRect(-plen * 0.34, -w * 0.34, plen * 0.68, w * 0.24);
  }
  if (stripe) {
    ctx.fillStyle = stripe;
    ctx.fillRect(-plen * 0.08, -w * 0.48, plen * 0.16, w * 0.96);
  }
  ctx.restore();
}

function drawRcsJet(ctx: SpriteContext, x: number, y: number, len: number, w: number, intensity: number): void {
  ctx.save();
  const outer = ctx.createLinearGradient(x, y, x, y + len * 1.25);
  outer.addColorStop(0, `rgba(224, 242, 254, ${0.88 * intensity})`);
  outer.addColorStop(0.35, `rgba(125, 211, 252, ${0.55 * intensity})`);
  outer.addColorStop(0.8, `rgba(186, 230, 253, ${0.18 * intensity})`);
  outer.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.moveTo(x - w * 1.25, y);
  ctx.lineTo(x + w * 1.25, y);
  ctx.lineTo(x + w * 0.35, y + len * 1.25);
  ctx.lineTo(x - w * 0.35, y + len * 1.25);
  ctx.closePath();
  ctx.fill();

  const core = ctx.createLinearGradient(x, y, x, y + len * 0.72);
  core.addColorStop(0, `rgba(255, 255, 255, ${0.98 * intensity})`);
  core.addColorStop(0.5, `rgba(254, 215, 170, ${0.72 * intensity})`);
  core.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.6, y);
  ctx.lineTo(x + w * 0.6, y);
  ctx.lineTo(x, y + len * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHelmetFront(ctx: SpriteContext, cx: number, cy: number, time: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = SUIT_DK;
  roundRect(ctx, -6.9, -1.7, 1.8, 3.6, 0.7);
  ctx.fill();
  roundRect(ctx, 5.1, -1.7, 1.8, 3.6, 0.7);
  ctx.fill();
  const blink = 0.65 + 0.35 * Math.sin(time * 3.5);
  dot(ctx, [6, -0.7], 0.55, `rgba(56, 189, 248, ${blink})`);
  dot(ctx, [-6, -0.7], 0.45, ORANGE);

  const shell = ctx.createRadialGradient(-2, -3.2, 0.8, 0, 0, 7.2);
  shell.addColorStop(0, SUIT_HI);
  shell.addColorStop(0.62, SUIT);
  shell.addColorStop(1, SUIT_SH);
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.arc(0, -0.3, 6.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = ORANGE;
  roundRect(ctx, -1.1, -6.35, 2.2, 1.55, 0.6);
  ctx.fill();

  ctx.fillStyle = JOINT_DK;
  roundRect(ctx, -4.9, -3.55, 9.8, 6.65, 3.2);
  ctx.fill();

  const visor = ctx.createLinearGradient(-3.5, -3.4, 3.8, 3.1);
  visor.addColorStop(0, '#fef08a');
  visor.addColorStop(0.28, VISOR_MID);
  visor.addColorStop(0.68, '#d97706');
  visor.addColorStop(1, VISOR_BOT);
  ctx.fillStyle = visor;
  roundRect(ctx, -4.45, -3.15, 8.9, 5.85, 2.8);
  ctx.fill();

  ctx.save();
  roundRect(ctx, -4.45, -3.15, 8.9, 5.85, 2.8);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.moveTo(-4.8, -1);
  ctx.quadraticCurveTo(-1, -3.2, 2.8, -2.9);
  ctx.lineTo(1.2, -0.8);
  ctx.quadraticCurveTo(-1.5, -1.2, -4.6, 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(-2.1, -1.65, 1.45, 0.52, -0.35, 0, Math.PI * 2);
  ctx.fill();
  dot(ctx, [2.1, 1.3], 0.45, 'rgba(254, 240, 138, 0.75)');
  ctx.restore();

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -3.2, 4.15, 6.4, 1.55, 0.75);
  ctx.fill();

  ctx.fillStyle = RING;
  roundRect(ctx, -4.6, 5.15, 9.2, 1.75, 0.85);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  ctx.fillRect(-1.4, 5.4, 2.8, 0.65);

  ctx.restore();
}

function drawHelmetBack(ctx: SpriteContext, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = SUIT_DK;
  roundRect(ctx, -6.7, -1.5, 1.7, 3.3, 0.65);
  ctx.fill();
  roundRect(ctx, 5, -1.5, 1.7, 3.3, 0.65);
  ctx.fill();

  const shell = ctx.createRadialGradient(-1.5, -2.5, 1, 0, 0, 6.8);
  shell.addColorStop(0, SUIT_HI);
  shell.addColorStop(0.65, SUIT);
  shell.addColorStop(1, SUIT_SH);
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.arc(0, -0.3, 6.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = ORANGE;
  roundRect(ctx, -0.95, -6.2, 1.9, 5.6, 0.6);
  ctx.fill();
  ctx.fillStyle = BLUE;
  roundRect(ctx, -1.55, -0.2, 3.1, 1.4, 0.5);
  ctx.fill();

  ctx.fillStyle = RING;
  roundRect(ctx, -4.2, 4.7, 8.4, 1.6, 0.7);
  ctx.fill();

  ctx.restore();
}

export function drawAstronautFront(ctx: SpriteContext, time: number): void {
  const breathe = Math.sin(time * 2.2) * 0.4;
  const shoulderY = 14 + breathe * 0.3;
  const hipY = 30;
  const headY = 6 + breathe * 0.2;

  segment(ctx, [-3.9, hipY], [-5, 45.2], 5.1, SUIT_DK);
  segment(ctx, [3.9, hipY], [5, 45.2], 5.1, SUIT_DK);

  ctx.fillStyle = SUIT;
  roundRect(ctx, -6.9, hipY + 0.6, 4.9, 7.1, 1.8);
  ctx.fill();
  roundRect(ctx, 2, hipY + 0.6, 4.9, 7.1, 1.8);
  ctx.fill();
  ctx.fillStyle = SUIT_HI;
  ctx.fillRect(-6, hipY + 1.4, 1.4, 5);
  ctx.fillRect(2.9, hipY + 1.4, 1.4, 5);

  ctx.fillStyle = JOINT;
  roundRect(ctx, -7.1, hipY + 7, 5.2, 2.3, 0.8);
  ctx.fill();
  roundRect(ctx, 1.9, hipY + 7, 5.2, 2.3, 0.8);
  ctx.fill();
  ctx.fillStyle = SUIT_SH;
  ctx.fillRect(-6.7, hipY + 7.8, 4.4, 0.55);
  ctx.fillRect(2.3, hipY + 7.8, 4.4, 0.55);

  ctx.fillStyle = SUIT;
  roundRect(ctx, -7.3, hipY + 8.8, 5.4, 6.7, 1.7);
  ctx.fill();
  roundRect(ctx, 1.9, hipY + 8.8, 5.4, 6.7, 1.7);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  ctx.fillRect(-7.1, hipY + 13, 5, 1.1);
  ctx.fillRect(2.1, hipY + 13, 5, 1.1);

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -8.5, 43.8, 6.8, 4.2, 1.5);
  ctx.fill();
  roundRect(ctx, 1.7, 43.8, 6.8, 4.2, 1.5);
  ctx.fill();
  ctx.fillStyle = BOOT_SOLE;
  roundRect(ctx, -8.7, 46.5, 7.2, 1.8, 0.7);
  ctx.fill();
  roundRect(ctx, 1.5, 46.5, 7.2, 1.8, 0.7);
  ctx.fill();

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -9.8, shoulderY - 3.6, 19.6, 12.6, 2.4);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  segment(ctx, [7.6, shoulderY - 3.5], [8.3, shoulderY - 9.2], 0.75, RING_HI);
  dot(ctx, [8.3, shoulderY - 9.5], 0.75, ORANGE);

  const elbowL: Point = [-10.7, shoulderY + 7.2];
  const elbowR: Point = [10.7, shoulderY + 7.2];
  const handL: Point = [-11.4, hipY - 1.4];
  const handR: Point = [11.4, hipY - 1.4];

  rotatedLimb(ctx, [-8.2, shoulderY + 1], elbowL, 4.6, 0.9, SUIT_HI, ORANGE, 1.6);
  rotatedLimb(ctx, [8.2, shoulderY + 1], elbowR, 4.6, 0.9, SUIT_HI, BLUE, 1.6);
  dot(ctx, elbowL, 2.15, JOINT);
  dot(ctx, elbowR, 2.15, JOINT);
  rotatedLimb(ctx, elbowL, handL, 4.6, 0.94, SUIT_HI, null, 1.6);
  rotatedLimb(ctx, elbowR, handR, 4.6, 0.94, SUIT_HI, null, 1.6);

  segment(ctx, [-11.1, hipY - 3.5], [-11.3, hipY - 2.6], 4.8, RING);
  segment(ctx, [11.1, hipY - 3.5], [11.3, hipY - 2.6], 4.8, RING);
  dot(ctx, handL, 2.35, SUIT_SH);
  dot(ctx, handR, 2.35, SUIT_SH);
  dot(ctx, [handL[0], handL[1] + 0.3], 1.35, JOINT_DK);
  dot(ctx, [handR[0], handR[1] + 0.3], 1.35, JOINT_DK);

  ctx.fillStyle = SUIT;
  roundRect(ctx, -8.8, shoulderY - 2.2, 17.6, hipY - shoulderY + 3.4, 3.2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -8.5, shoulderY + 6.5, 17, 4.2, 1.5);
  ctx.fill();

  ctx.fillStyle = JOINT;
  roundRect(ctx, -6.5, shoulderY - 2.1, 2.1, 14.5, 0.8);
  ctx.fill();
  roundRect(ctx, 4.4, shoulderY - 2.1, 2.1, 14.5, 0.8);
  ctx.fill();

  ctx.fillStyle = RING;
  roundRect(ctx, -8.3, hipY - 2.8, 16.6, 2.6, 0.9);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  roundRect(ctx, -2, hipY - 2.5, 4, 2, 0.5);
  ctx.fill();

  dot(ctx, [4.6, shoulderY + 0.7], 1.45, BLUE);
  dot(ctx, [4.6, shoulderY + 0.7], 0.65, '#fef08a');

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -4.3, shoulderY + 1.2, 8.6, 6.2, 1.3);
  ctx.fill();
  ctx.strokeStyle = RING;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, -3.4, shoulderY + 2.1, 3.6, 2.2, 0.4);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-3, shoulderY + 2.7, 2.2, 0.5);
  ctx.fillRect(-3, shoulderY + 3.4, 1.5, 0.4);
  dot(ctx, [1.5, shoulderY + 2.8], 0.65, '#ef4444');
  dot(ctx, [3, shoulderY + 2.8], 0.65, '#22c55e');
  dot(ctx, [1.5, shoulderY + 4.9], 0.65, ORANGE);
  dot(ctx, [3, shoulderY + 4.9], 0.65, BLUE);
  ctx.fillStyle = JOINT;
  roundRect(ctx, -3.4, shoulderY + 5, 3.6, 1.2, 0.4);
  ctx.fill();

  drawHelmetFront(ctx, 0, headY, time);
}

export function drawAstronautBack(ctx: SpriteContext, pose: OutfitBackPose): void {
  const { shoulderY, hipY, headY, handL, handR, footL, footR, legBend, time, airborne } = pose;

  const hipL: Point = [-4, hipY];
  const hipR: Point = [4, hipY];
  const kneeL = kneeFor(hipL, footL, legBend);
  const kneeR = kneeFor(hipR, footR, -legBend);

  rotatedLimb(ctx, hipL, kneeL, 5.1, 0.9, SUIT_HI, null, 1.6);
  rotatedLimb(ctx, hipR, kneeR, 5.1, 0.9, SUIT_HI, null, 1.6);
  dot(ctx, kneeL, 2.2, JOINT);
  dot(ctx, kneeR, 2.2, JOINT);
  rotatedLimb(ctx, kneeL, footL, 5.1, 0.95, SUIT_HI, ORANGE, 1.6);
  rotatedLimb(ctx, kneeR, footR, 5.1, 0.95, SUIT_HI, ORANGE, 1.6);

  dot(ctx, footL, 2.85, SUIT_SH);
  dot(ctx, footR, 2.85, SUIT_SH);
  dot(ctx, [footL[0], footL[1] + 0.9], 1.85, BOOT_SOLE);
  dot(ctx, [footR[0], footR[1] + 0.9], 1.85, BOOT_SOLE);

  const shoulderL: Point = [-7.8, shoulderY + 0.6];
  const shoulderR: Point = [7.8, shoulderY + 0.6];
  const elbowL = kneeFor(shoulderL, handL, -0.15);
  const elbowR = kneeFor(shoulderR, handR, 0.15);
  rotatedLimb(ctx, shoulderL, elbowL, 4.5, 0.88, SUIT_HI, ORANGE, 1.5);
  rotatedLimb(ctx, shoulderR, elbowR, 4.5, 0.88, SUIT_HI, BLUE, 1.5);
  dot(ctx, elbowL, 2, JOINT);
  dot(ctx, elbowR, 2, JOINT);
  rotatedLimb(ctx, elbowL, handL, 4.5, 0.94, SUIT_HI, null, 1.5);
  rotatedLimb(ctx, elbowR, handR, 4.5, 0.94, SUIT_HI, null, 1.5);

  dot(ctx, handL, 2.35, SUIT_SH);
  dot(ctx, handR, 2.35, SUIT_SH);
  dot(ctx, handL, 1.25, RING);
  dot(ctx, handR, 1.25, RING);

  ctx.fillStyle = SUIT;
  roundRect(ctx, -8.5, shoulderY - 2, 17, hipY - shoulderY + 3.2, 3);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = RING;
  roundRect(ctx, -8, hipY - 2.7, 16, 2.5, 0.85);
  ctx.fill();

  const nozzleY = shoulderY + 12.6;
  if (airborne) {
    const pulse = 1 + Math.sin(time * 22) * 0.14;
    drawRcsJet(ctx, -5.2, nozzleY, 12.5 * pulse, 2.35, 1);
    drawRcsJet(ctx, 5.2, nozzleY, 12.5 * pulse, 2.35, 1);
  } else {
    const puff = 0.55 + Math.sin(time * 9) * 0.25;
    drawRcsJet(ctx, -5.2, nozzleY, 2.8 * puff, 1.15, 0.35);
    drawRcsJet(ctx, 5.2, nozzleY, 2.8 * puff, 1.15, 0.35);
  }

  segment(ctx, [6.2, shoulderY - 3.6], [6.8, shoulderY - 9.4], 0.8, RING_HI);
  dot(ctx, [6.8, shoulderY - 9.7], 0.85, ORANGE);

  const pack = ctx.createLinearGradient(-7.6, shoulderY - 3.5, 7.6, shoulderY + 12.5);
  pack.addColorStop(0, SUIT_HI);
  pack.addColorStop(0.65, SUIT);
  pack.addColorStop(1, SUIT_SH);
  ctx.fillStyle = pack;
  roundRect(ctx, -7.8, shoulderY - 3.6, 15.6, 15.4, 2.3);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.fillStyle = RING;
  roundRect(ctx, -6.9, shoulderY - 3.1, 13.8, 2.4, 0.8);
  ctx.fill();
  dot(ctx, [-4.8, shoulderY - 1.9], 0.55, '#22c55e');
  dot(ctx, [-3, shoulderY - 1.9], 0.55, '#38bdf8');
  ctx.fillStyle = ORANGE;
  roundRect(ctx, 1.2, shoulderY - 2.4, 4.4, 1, 0.4);
  ctx.fill();

  ctx.fillStyle = SUIT_SH;
  roundRect(ctx, -5.8, shoulderY + 0.5, 11.6, 8.6, 1.4);
  ctx.fill();
  ctx.fillStyle = BLUE;
  roundRect(ctx, -4.6, shoulderY + 1.8, 9.2, 1.6, 0.6);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  roundRect(ctx, -4.6, shoulderY + 4.1, 5.6, 1.2, 0.5);
  ctx.fill();

  ctx.fillStyle = JOINT;
  for (let i = 0; i < 3; i++) ctx.fillRect(-4.6, shoulderY + 6.1 + i * 0.9, 9.2, 0.45);

  ctx.fillStyle = RING;
  roundRect(ctx, -6.8, shoulderY + 11.2, 3.2, 1.9, 0.6);
  ctx.fill();
  roundRect(ctx, 3.6, shoulderY + 11.2, 3.2, 1.9, 0.6);
  ctx.fill();
  ctx.fillStyle = airborne ? '#fde68a' : '#38bdf8';
  ctx.fillRect(-6.1, shoulderY + 12.6, 1.8, 0.55);
  ctx.fillRect(4.3, shoulderY + 12.6, 1.8, 0.55);

  drawHelmetBack(ctx, 0, headY);
}
