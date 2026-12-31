type Point = [number, number];

const RED = '#c81d28';
const RED_HI = '#ea3844';
const RED_DK = '#760c14';
const GOLD = '#f2be42';
const GOLD_HI = '#ffe17d';
const GOLD_DK = '#b37d18';
const DARK = '#24181e';
const CYAN = '#46f3ff';
const CYAN_CORE = '#dcfdff';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function segment(ctx: CanvasRenderingContext2D, a: Point, b: Point, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function kneeFor(from: Point, to: Point, bend: number): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return [(from[0] + to[0]) / 2 - dy * bend, (from[1] + to[1]) / 2 + dx * bend];
}

function rotatedPlate(ctx: CanvasRenderingContext2D, a: Point, b: Point, w: number, hRatio: number, color: string, highlight: string | null, r: number): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const plen = Math.hypot(dx, dy) * hRatio;
  ctx.save();
  ctx.translate(a[0] + dx * 0.5, a[1] + dy * 0.5);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = color;
  roundRect(ctx, -plen / 2, -w / 2, plen, w, r);
  ctx.fill();
  if (highlight) {
    ctx.fillStyle = highlight;
    ctx.fillRect(-plen * 0.36, -w * 0.3, plen * 0.72, w * 0.25);
  }
  ctx.restore();
}

function drawArcReactor(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 0.88 + Math.sin(time * 4) * 0.12;
  const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 2.5);
  glow.addColorStop(0, `rgba(70, 243, 255, ${0.72 * pulse})`);
  glow.addColorStop(0.45, `rgba(70, 243, 255, ${0.24 * pulse})`);
  glow.addColorStop(1, 'rgba(70, 243, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
  ctx.fill();

  dot(ctx, [0, 0], r * 1.24, '#1b1f27');
  ctx.strokeStyle = '#c5ceda';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.16, 0, Math.PI * 2);
  ctx.stroke();

  dot(ctx, [0, 0], r * 0.9, CYAN);
  ctx.strokeStyle = '#1b2833';
  ctx.lineWidth = 0.32;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.46);
    ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
    ctx.stroke();
  }
  dot(ctx, [0, 0], r * 0.5, CYAN_CORE);
  dot(ctx, [0, 0], r * 0.24, '#ffffff');
  ctx.restore();
}

function drawRepulsorGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 0.9): void {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.1);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.35, `rgba(70,243,255,${alpha * 0.85})`);
  g.addColorStop(1, 'rgba(70,243,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
  dot(ctx, [x, y], r * 0.52, '#ffffff');
  ctx.restore();
}

function drawThrusterJet(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, w: number): void {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x, y + len);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.28, 'rgba(110,246,255,0.85)');
  grad.addColorStop(0.75, 'rgba(56,189,248,0.32)');
  grad.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y + len);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShoulderPauldron(ctx: CanvasRenderingContext2D, x: number, y: number, side: -1 | 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-1.8, -2.5);
  ctx.quadraticCurveTo(2.4, -2.8, 3.3, 0.9);
  ctx.lineTo(2.6, 2.7);
  ctx.lineTo(-1.8, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = RED_DK;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  ctx.fillStyle = RED_HI;
  ctx.beginPath();
  ctx.moveTo(-0.8, -1.8);
  ctx.quadraticCurveTo(1.5, -1.8, 2.1, 0.2);
  ctx.lineTo(-0.8, 0.4);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-1.6, 1.6);
  ctx.lineTo(2.6, 2.3);
  ctx.stroke();
  ctx.restore();
}

function drawHelmetFront(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = GOLD_DK;
  roundRect(ctx, -6.35, -1.4, 1.65, 3.5, 0.65);
  ctx.fill();
  roundRect(ctx, 4.7, -1.4, 1.65, 3.5, 0.65);
  ctx.fill();
  dot(ctx, [-5.5, 0.3], 0.5, DARK);
  dot(ctx, [5.5, 0.3], 0.5, DARK);

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-5.25, -1.6);
  ctx.quadraticCurveTo(-5.35, -6.4, 0, -6.7);
  ctx.quadraticCurveTo(5.35, -6.4, 5.25, -1.6);
  ctx.lineTo(4.7, 3.1);
  ctx.quadraticCurveTo(3.9, 5.65, 0, 6.1);
  ctx.quadraticCurveTo(-3.9, 5.65, -4.7, 3.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = RED_DK;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = RED_HI;
  ctx.beginPath();
  ctx.moveTo(-2.4, -5.65);
  ctx.quadraticCurveTo(0, -6.2, 2.4, -5.65);
  ctx.lineTo(1.85, -3.9);
  ctx.lineTo(-1.85, -3.9);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(-1.9, -4.65);
  ctx.lineTo(1.9, -4.65);
  ctx.lineTo(2.35, -3.35);
  ctx.lineTo(3.95, -2.35);
  ctx.lineTo(4.05, 0.65);
  ctx.lineTo(3.2, 2.0);
  ctx.lineTo(2.85, 3.75);
  ctx.lineTo(1.65, 5.25);
  ctx.lineTo(-1.65, 5.25);
  ctx.lineTo(-2.85, 3.75);
  ctx.lineTo(-3.2, 2.0);
  ctx.lineTo(-4.05, 0.65);
  ctx.lineTo(-3.95, -2.35);
  ctx.lineTo(-2.35, -3.35);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = GOLD_HI;
  ctx.beginPath();
  ctx.moveTo(-1.5, -4.3);
  ctx.lineTo(1.5, -4.3);
  ctx.lineTo(1.7, -2.1);
  ctx.lineTo(-1.7, -2.1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = GOLD_DK;
  ctx.beginPath();
  ctx.moveTo(-3.8, 0.6);
  ctx.lineTo(-2.0, 1.35);
  ctx.lineTo(-2.2, 4.35);
  ctx.lineTo(-2.85, 3.75);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3.8, 0.6);
  ctx.lineTo(2.0, 1.35);
  ctx.lineTo(2.2, 4.35);
  ctx.lineTo(2.85, 3.75);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-0.85, -4.65);
  ctx.lineTo(0.85, -4.65);
  ctx.lineTo(0.45, -2.8);
  ctx.lineTo(-0.45, -2.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = RED_DK;
  ctx.beginPath();
  ctx.moveTo(-1.3, 5.15);
  ctx.lineTo(1.3, 5.15);
  ctx.lineTo(1.0, 5.8);
  ctx.lineTo(-1.0, 5.8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(105,60,10,0.6)';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(-3.65, -0.8);
  ctx.lineTo(-1.1, -0.15);
  ctx.lineTo(1.1, -0.15);
  ctx.lineTo(3.65, -0.8);
  ctx.stroke();

  ctx.strokeStyle = '#361f0a';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-1.6, 3.25);
  ctx.lineTo(-0.7, 3.05);
  ctx.lineTo(0.7, 3.05);
  ctx.lineTo(1.6, 3.25);
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 4;
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.moveTo(-3.55, -0.6);
  ctx.lineTo(-0.92, 0.05);
  ctx.lineTo(-1.05, 0.85);
  ctx.lineTo(-3.45, 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3.55, -0.6);
  ctx.lineTo(0.92, 0.05);
  ctx.lineTo(1.05, 0.85);
  ctx.lineTo(3.45, 0.45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(-3.25, -0.3);
  ctx.lineTo(-1.15, 0.16);
  ctx.lineTo(-1.26, 0.65);
  ctx.lineTo(-3.16, 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3.25, -0.3);
  ctx.lineTo(1.15, 0.16);
  ctx.lineTo(1.26, 0.65);
  ctx.lineTo(3.16, 0.34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-2.65, 0.04, 1.05, 0.3);
  ctx.fillRect(1.6, 0.04, 1.05, 0.3);
  ctx.restore();

  ctx.restore();
}

function drawHelmetBack(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = GOLD_DK;
  roundRect(ctx, -6.2, -1.3, 1.6, 3.2, 0.65);
  ctx.fill();
  roundRect(ctx, 4.6, -1.3, 1.6, 3.2, 0.65);
  ctx.fill();

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-5.25, -1.2);
  ctx.quadraticCurveTo(-5.4, -6.2, 0, -6.5);
  ctx.quadraticCurveTo(5.4, -6.2, 5.25, -1.2);
  ctx.lineTo(4.5, 3.3);
  ctx.quadraticCurveTo(0, 5.5, -4.5, 3.3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = RED_DK;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(-2.7, -4.9);
  ctx.lineTo(2.7, -4.9);
  ctx.lineTo(3.1, -1.2);
  ctx.lineTo(1.7, 0.3);
  ctx.lineTo(-1.7, 0.3);
  ctx.lineTo(-3.1, -1.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = RED_DK;
  ctx.fillRect(-0.8, -5.85, 1.6, 9.5);
  ctx.fillStyle = GOLD_HI;
  ctx.fillRect(-1.85, -4.6, 0.65, 2.7);
  ctx.fillRect(1.2, -4.6, 0.65, 2.7);

  ctx.fillStyle = DARK;
  roundRect(ctx, -3.5, 2.4, 7.0, 2.2, 0.8);
  ctx.fill();
  ctx.fillStyle = CYAN;
  ctx.fillRect(-1.35, 3.1, 2.7, 0.52);

  ctx.restore();
}

export interface IronManBackPose {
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

export function drawIronManFront(ctx: CanvasRenderingContext2D, time: number): void {
  const breathe = Math.sin(time * 2.2) * 0.4;
  const shoulderY = 14 + breathe * 0.3;
  const hipY = 30;
  const headY = 6 + breathe * 0.2;

  drawThrusterJet(ctx, -5.1, 47.4, 3.4 + Math.sin(time * 12) * 0.6, 1.65);
  drawThrusterJet(ctx, 5.1, 47.4, 3.4 + Math.cos(time * 12) * 0.6, 1.65);

  segment(ctx, [-3.9, hipY], [-5.1, 45.2], 4.6, RED_DK);
  segment(ctx, [3.9, hipY], [5.1, 45.2], 4.6, RED_DK);
  ctx.fillStyle = GOLD;
  roundRect(ctx, -6.5, hipY + 0.9, 4.3, 6.7, 1.4);
  ctx.fill();
  roundRect(ctx, 2.2, hipY + 0.9, 4.3, 6.7, 1.4);
  ctx.fill();
  ctx.fillStyle = GOLD_HI;
  ctx.fillRect(-5.7, hipY + 1.6, 1.3, 4.8);
  ctx.fillRect(3.0, hipY + 1.6, 1.3, 4.8);
  ctx.fillStyle = DARK;
  roundRect(ctx, -6.7, hipY + 7.1, 4.6, 2.1, 0.7);
  ctx.fill();
  roundRect(ctx, 2.1, hipY + 7.1, 4.6, 2.1, 0.7);
  ctx.fill();
  ctx.fillStyle = RED;
  roundRect(ctx, -7.1, hipY + 8.5, 4.9, 7.1, 1.4);
  ctx.fill();
  roundRect(ctx, 2.2, hipY + 8.5, 4.9, 7.1, 1.4);
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-6.8, hipY + 9.2, 4.3, 1.0);
  ctx.fillRect(2.5, hipY + 9.2, 4.3, 1.0);
  ctx.fillStyle = RED;
  roundRect(ctx, -8.3, 44.1, 6.4, 3.8, 1.4);
  ctx.fill();
  roundRect(ctx, 1.9, 44.1, 6.4, 3.8, 1.4);
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-7.5, 44.4, 4.8, 1.0);
  ctx.fillRect(2.7, 44.4, 4.8, 1.0);

  const elbowL: Point = [-10.5, shoulderY + 7.4];
  const elbowR: Point = [10.5, shoulderY + 7.4];
  const handL: Point = [-11.4, hipY - 1.5];
  const handR: Point = [11.4, hipY - 1.5];

  segment(ctx, [-8.2, shoulderY + 1.0], elbowL, 4.0, DARK);
  segment(ctx, [8.2, shoulderY + 1.0], elbowR, 4.0, DARK);
  rotatedPlate(ctx, [-8.2, shoulderY + 1.0], elbowL, 4.1, 0.85, GOLD, GOLD_HI, 1.2);
  rotatedPlate(ctx, [8.2, shoulderY + 1.0], elbowR, 4.1, 0.85, GOLD, GOLD_HI, 1.2);
  dot(ctx, elbowL, 1.9, DARK);
  dot(ctx, elbowR, 1.9, DARK);
  rotatedPlate(ctx, elbowL, handL, 4.4, 0.92, RED, RED_HI, 1.4);
  rotatedPlate(ctx, elbowR, handR, 4.4, 0.92, RED, RED_HI, 1.4);
  segment(ctx, [-11.1, hipY - 3.6], [-11.3, hipY - 2.6], 4.6, GOLD);
  segment(ctx, [11.1, hipY - 3.6], [11.3, hipY - 2.6], 4.6, GOLD);

  ctx.fillStyle = DARK;
  roundRect(ctx, -7.0, shoulderY + 7, 14.0, 9.5, 2.8);
  ctx.fill();

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-6.7, hipY - 2.6);
  ctx.lineTo(6.7, hipY - 2.6);
  ctx.lineTo(7.1, hipY + 1.4);
  ctx.lineTo(0, hipY + 3.0);
  ctx.lineTo(-7.1, hipY + 1.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-6.4, hipY - 1.9, 2.6, 2.2);
  ctx.fillRect(3.8, hipY - 1.9, 2.6, 2.2);
  ctx.fillStyle = GOLD_HI;
  ctx.fillRect(-1.9, hipY - 2.1, 3.8, 1.5);

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(-6.7, shoulderY + 6.8);
  ctx.lineTo(-3.4, shoulderY + 6.8);
  ctx.lineTo(-3.9, hipY - 2.6);
  ctx.lineTo(-6.1, hipY - 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6.7, shoulderY + 6.8);
  ctx.lineTo(3.4, shoulderY + 6.8);
  ctx.lineTo(4.0, hipY - 2.6);
  ctx.lineTo(6.1, hipY - 2.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = RED;
  roundRect(ctx, -3.1, shoulderY + 7.2, 6.2, 2.2, 0.7);
  ctx.fill();
  roundRect(ctx, -2.9, shoulderY + 9.9, 5.8, 2.0, 0.7);
  ctx.fill();
  roundRect(ctx, -2.7, shoulderY + 12.4, 5.4, 1.8, 0.7);
  ctx.fill();

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-9.3, shoulderY - 2.3);
  ctx.lineTo(9.3, shoulderY - 2.3);
  ctx.lineTo(8.0, shoulderY + 6.8);
  ctx.lineTo(0, shoulderY + 8.5);
  ctx.lineTo(-8.0, shoulderY + 6.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = RED_DK;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(-8.2, shoulderY - 2.5);
  ctx.lineTo(-3.0, shoulderY - 2.5);
  ctx.lineTo(-3.6, shoulderY + 0.5);
  ctx.lineTo(-7.4, shoulderY + 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8.2, shoulderY - 2.5);
  ctx.lineTo(3.0, shoulderY - 2.5);
  ctx.lineTo(3.6, shoulderY + 0.5);
  ctx.lineTo(7.4, shoulderY + 0.1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = RED_HI;
  ctx.beginPath();
  ctx.moveTo(-7.0, shoulderY + 0.8);
  ctx.lineTo(-2.8, shoulderY + 1.4);
  ctx.lineTo(-3.2, shoulderY + 4.7);
  ctx.lineTo(-6.6, shoulderY + 4.1);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7.0, shoulderY + 0.8);
  ctx.lineTo(2.8, shoulderY + 1.4);
  ctx.lineTo(3.2, shoulderY + 4.7);
  ctx.lineTo(6.6, shoulderY + 4.1);
  ctx.closePath();
  ctx.fill();

  drawShoulderPauldron(ctx, -8.3, shoulderY + 0.2, -1);
  drawShoulderPauldron(ctx, 8.3, shoulderY + 0.2, 1);

  ctx.fillStyle = DARK;
  roundRect(ctx, -3.4, shoulderY - 4.0, 6.8, 2.5, 0.8);
  ctx.fill();

  drawArcReactor(ctx, 0, shoulderY + 3.2, 2.55, time);

  dot(ctx, handL, 2.25, RED);
  dot(ctx, handR, 2.25, RED);
  drawRepulsorGlow(ctx, handL[0], handL[1] + 0.2, 0.95, 0.85);
  drawRepulsorGlow(ctx, handR[0], handR[1] + 0.2, 0.95, 0.85);

  drawHelmetFront(ctx, 0, headY);
}

export function drawIronManBack(ctx: CanvasRenderingContext2D, pose: IronManBackPose): void {
  const { shoulderY, hipY, headY, handL, handR, footL, footR, legBend, time, airborne } = pose;
  const jetLen = airborne ? 9.5 + Math.sin(time * 20) * 1.6 : 4.2 + Math.sin(time * 12) * 0.7;
  drawThrusterJet(ctx, footL[0], footL[1] + 1.8, jetLen, 1.9);
  drawThrusterJet(ctx, footR[0], footR[1] + 1.8, jetLen, 1.9);

  const hipL: Point = [-3.8, hipY];
  const hipR: Point = [3.8, hipY];
  const kneeL = kneeFor(hipL, footL, legBend);
  const kneeR = kneeFor(hipR, footR, -legBend);

  segment(ctx, hipL, kneeL, 4.4, DARK);
  segment(ctx, hipR, kneeR, 4.4, DARK);
  rotatedPlate(ctx, hipL, kneeL, 4.7, 0.88, GOLD, GOLD_HI, 1.4);
  rotatedPlate(ctx, hipR, kneeR, 4.7, 0.88, GOLD, GOLD_HI, 1.4);
  dot(ctx, kneeL, 2.1, DARK);
  dot(ctx, kneeR, 2.1, DARK);
  rotatedPlate(ctx, kneeL, footL, 4.8, 0.94, RED, RED_HI, 1.4);
  rotatedPlate(ctx, kneeR, footR, 4.8, 0.94, RED, RED_HI, 1.4);

  dot(ctx, footL, 2.75, RED);
  dot(ctx, footR, 2.75, RED);
  dot(ctx, [footL[0], footL[1] + 0.85], 1.15, CYAN);
  dot(ctx, [footR[0], footR[1] + 0.85], 1.15, CYAN);

  const shL: Point = [-7.8, shoulderY + 0.5];
  const shR: Point = [7.8, shoulderY + 0.5];
  const elL = kneeFor(shL, handL, -0.14);
  const elR = kneeFor(shR, handR, 0.14);
  segment(ctx, shL, elL, 3.8, DARK);
  segment(ctx, shR, elR, 3.8, DARK);
  rotatedPlate(ctx, shL, elL, 4.0, 0.86, GOLD, GOLD_HI, 1.2);
  rotatedPlate(ctx, shR, elR, 4.0, 0.86, GOLD, GOLD_HI, 1.2);
  dot(ctx, elL, 1.85, DARK);
  dot(ctx, elR, 1.85, DARK);
  rotatedPlate(ctx, elL, handL, 4.3, 0.92, RED, RED_HI, 1.3);
  rotatedPlate(ctx, elR, handR, 4.3, 0.92, RED, RED_HI, 1.3);

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-8.9, shoulderY - 2.3);
  ctx.lineTo(8.9, shoulderY - 2.3);
  ctx.lineTo(7.4, hipY - 0.5);
  ctx.lineTo(0, hipY + 1.8);
  ctx.lineTo(-7.4, hipY - 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = RED_DK;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  drawShoulderPauldron(ctx, -7.8, shoulderY + 0.2, -1);
  drawShoulderPauldron(ctx, 7.8, shoulderY + 0.2, 1);

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(-6.8, shoulderY - 0.1);
  ctx.lineTo(-2.0, shoulderY + 1.2);
  ctx.lineTo(-2.4, shoulderY + 7.2);
  ctx.lineTo(-6.0, shoulderY + 5.8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6.8, shoulderY - 0.1);
  ctx.lineTo(2.0, shoulderY + 1.2);
  ctx.lineTo(2.4, shoulderY + 7.2);
  ctx.lineTo(6.0, shoulderY + 5.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = DARK;
  roundRect(ctx, -1.6, shoulderY - 0.8, 3.2, 13.5, 1.0);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = GOLD_DK;
    ctx.fillRect(-1.1, shoulderY + 0.6 + i * 3.0, 2.2, 1.3);
  }

  drawRepulsorGlow(ctx, -4.3, shoulderY + 6.9, 0.95, 0.72);
  drawRepulsorGlow(ctx, 4.3, shoulderY + 6.9, 0.95, 0.72);

  ctx.fillStyle = GOLD;
  roundRect(ctx, -6.4, hipY - 2.6, 12.8, 2.3, 0.8);
  ctx.fill();

  dot(ctx, handL, 2.25, RED);
  dot(ctx, handR, 2.25, RED);
  drawRepulsorGlow(ctx, handL[0], handL[1], 0.85, 0.78);
  drawRepulsorGlow(ctx, handR[0], handR[1], 0.85, 0.78);

  drawHelmetBack(ctx, 0, headY);
}
