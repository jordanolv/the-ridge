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

const graphite = '#131d30';
const steel = '#36435b';

function plate(ctx: CanvasRenderingContext2D, color: string, ...points: Point[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  ctx.fill();
}

function panel(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, r: number): void {
  ctx.fillStyle = color;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
}

function shell(ctx: CanvasRenderingContext2D, look: ClimberLook, a: Point, b: Point, width: number, gold: boolean): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  const w = width / 2;
  ctx.save();
  ctx.translate(...a);
  ctx.rotate(Math.atan2(-dx, dy));
  ctx.scale(1, length / 8);
  plate(ctx, gold ? '#aa5b20' : look.jacketShade, [-w, 0.6], [w, 0.6], [w * 0.8, 6.7], [0, 7.7], [-w * 0.8, 6.7]);
  plate(ctx, gold ? look.headColor : look.jacket, [-w, 0.6], [w * 0.65, 0.6], [w * 0.4, 5.6], [-w * 0.8, 6.7]);
  plate(ctx, gold ? '#fff1aa' : '#ff6951', [-w, 0.6], [w * 0.65, 0.6], [-w * 0.6, 1.6], [-w * 0.8, 4.7]);
  panel(ctx, graphite, -w * 0.8, 5.2, 1.6 * w, 0.7, 0.3);
  ctx.restore();
}

function armoredLimb(ctx: CanvasRenderingContext2D, look: ClimberLook, start: Point, end: Point, bend: number, arm: boolean): void {
  const width = arm ? 4.3 : 5.1;
  const joint = limb(ctx, start, end, bend, width - 0.7, graphite);
  shell(ctx, look, start, joint, width, false);
  shell(ctx, look, joint, end, width + 0.4, arm);
  dot(ctx, joint, width * 0.48, graphite);
  dot(ctx, joint, width * 0.33, arm ? steel : look.headColor);
  dot(ctx, joint, 0.61, arm ? look.accent : look.jacketShade);
  const [x, y] = end;
  if (arm) {
    dot(ctx, end, 2.25, graphite);
    panel(ctx, look.jacket, x - 1.8, y - 1.35, 3.6, 2.6, 1);
    panel(ctx, look.accent, x - 1, y - 0.7, 2, 0.65, 0.3);
  } else {
    panel(ctx, graphite, x - 3.2, y - 2.4, 6.4, 4.6, 1.4);
    panel(ctx, look.jacket, x - 2.9, y - 2.2, 5.8, 2.8, 1.1);
    panel(ctx, look.accent, x - 1.7, y + 0.9, 3.4, 0.55, 0.25);
  }
}

function alpineHelmet(ctx: CanvasRenderingContext2D, look: ClimberLook, headY: number, front: boolean): void {
  ctx.save();
  ctx.translate(0, headY);
  panel(ctx, graphite, -7, -6.9, 14, 14, 5.6);
  panel(ctx, look.jacketShade, -6.6, -6.5, 13.2, 12.4, 5.1);
  panel(ctx, look.jacket, -6.45, -6.45, 12.9, 10.1, 4.7);
  plate(ctx, '#ff7155', [-5.7, -3.4], [-4.6, -5.2], [-2.4, -6.1], [1.2, -6.1], [-3.6, -5]);
  for (const side of [-1, 1]) {
    const x = side * 6.4;
    panel(ctx, graphite, x - 1.1, -1.7, 2.2, 5.2, 0.9);
    panel(ctx, look.headColor, x - 0.77, -1.25, 1.54, 3.7, 0.6);
    dot(ctx, [x, 1.5], 0.43, graphite);
  }
  if (front) {
    panel(ctx, graphite, -6.4, -3.6, 12.8, 7.9, 3.3);
    const lens = ctx.createLinearGradient(0, -3, 0, 3.6);
    lens.addColorStop(0, '#88fdff');
    lens.addColorStop(0.35, '#119bbd');
    lens.addColorStop(1, '#102844');
    ctx.fillStyle = lens;
    roundRect(ctx, -5.85, -3, 11.7, 6.7, 2.8);
    ctx.fill();
    plate(ctx, '#133453', [-5.6, 1.6], [-2.1, -0.8], [-0.5, 0.7], [1.8, -1.2], [5.4, 1.9], [3.8, 3.1], [-3.6, 3.1]);
    plate(ctx, '#adf9ff', [-3.7, 0.3], [-2.1, -0.8], [-1, 0.25], [-2.2, -0.1]);
    plate(ctx, '#c6ffff', [0.35, 0], [1.8, -1.2], [3.4, 0.2], [1.7, -0.38]);
    panel(ctx, '#e1ffff', -4.1, -2.35, 4.7, 0.55, 0.25);
    for (const x of [-1.6, 0, 1.6]) panel(ctx, steel, x - 0.45, 4.6, 0.9, 1.6, 0.4);
  } else {
    plate(ctx, look.headColor, [-2.1, -6.5], [2.1, -6.5], [1.25, 0], [-1.25, 0]);
    panel(ctx, graphite, -5.9, -0.8, 11.8, 3.2, 1.2);
    panel(ctx, look.accent, -3.4, 0.25, 6.8, 0.85, 0.4);
    for (const x of [-3, 3]) panel(ctx, look.pack, x - 1.1, 3.1, 2.2, 0.8, 0.4);
  }
  ctx.restore();
}

interface ArmorPose {
  front: boolean;
  shoulderY: number;
  hipY: number;
  headY: number;
  handL: Point;
  handR: Point;
  footL: Point;
  footR: Point;
  legBend: number;
  time: number;
}

function alpineArmor(ctx: CanvasRenderingContext2D, look: ClimberLook, pose: ArmorPose): void {
  const { shoulderY, hipY, headY, front, handL, handR, footL, footR, legBend, time } = pose;
  armoredLimb(ctx, look, [-3.5, hipY], footL, legBend, false);
  armoredLimb(ctx, look, [3.5, hipY], footR, -legBend, false);
  armoredLimb(ctx, look, [-8, shoulderY], handL, front ? 0.14 : -0.12, true);
  armoredLimb(ctx, look, [8, shoulderY], handR, front ? -0.14 : 0.12, true);

  ctx.save();
  ctx.translate(0, shoulderY);
  const waist = hipY - shoulderY;
  panel(ctx, graphite, -6.7, -2.2, 13.4, waist + 4, 3);
  for (let y = waist - 2.3; y > 7; y -= 2.5) {
    plate(ctx, look.jacketShade, [-6.4, y - 1.6], [0, y - 0.6], [6.4, y - 1.6], [6.2, y], [0, y + 1.1], [-6.2, y]);
    plate(ctx, look.jacket, [-5.9, y - 1.6], [0, y - 0.6], [5.9, y - 1.6], [0, y + 0.2]);
  }
  panel(ctx, look.headColor, -2, waist - 1.25, 4, 2.5, 0.6);
  panel(ctx, graphite, -1.25, waist - 0.55, 2.5, 1.1, 0.3);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    plate(ctx, graphite, [4, -2.9], [9, -3.2], [11.6, -0.8], [11.9, 3], [7, 4.4], [4, 2]);
    plate(ctx, look.jacket, [4.5, -2.4], [8.8, -2.6], [11, -0.6], [11.3, 2.5], [7.6, 3.4]);
    plate(ctx, look.headColor, [6.4, -2.6], [8.7, -2.6], [11, -0.6], [11.2, 0.7], [8.2, -1.4], [6.4, -1.4]);
    plate(ctx, look.jacket, [0, 0], [7.6, -1], [8.1, 5], [6.4, 9.3], [0, 11.3]);
    plate(ctx, look.jacketShade, [7.6, 0], [6.1, 7.4], [0, 11.3], [6.4, 9.3], [8.1, 5]);
    if (front) {
      plate(ctx, look.headColor, [7.4, 2.4], [6.8, 5.4], [2.8, 8.3], [2.8, 6.6]);
    } else {
      panel(ctx, graphite, 3.1, 1.4, 3.9, 10.7, 1.8);
      panel(ctx, look.pack, 3.6, 1.8, 2.9, 6.9, 1.2);
      panel(ctx, look.accent, 4, 9.4, 2.1, 1.5, 0.7);
    }
    ctx.restore();
  }
  if (front) {
    alpineBeacon(ctx, look, 6.2, time);
  } else {
    panel(ctx, steel, -2.7, 2, 5.4, 11, 1.5);
    for (const y of [4, 6.6, 9.2]) panel(ctx, graphite, -2.2, y, 4.4, 1.4, 0.6);
    panel(ctx, look.accent, -0.5, 3.6, 1, 7.3, 0.4);
  }
  ctx.restore();
  alpineHelmet(ctx, look, headY, front);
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

  if (look.outfit === 'alpine-armor') {
    alpineArmor(ctx, look, { front: false, shoulderY, hipY, headY, handL, handR, footL, footR, legBend, time });
    if (tools && (pose.kind === 'hang' || pose.kind === 'reach')) {
      iceAxe(ctx, handL, -1);
      iceAxe(ctx, handR, 1);
    }
    ctx.restore();
    return;
  }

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
  if (look.outfit === 'alpine-armor') {
    alpineArmor(ctx, look, {
      front: true, shoulderY, hipY, headY: 5.7 + breathe * 0.2, time,
      handL: [-10, 28], handR: [10, 28], footL: [-5, 46], footR: [5, 46], legBend: 0.06,
    });
    ctx.restore();
    return;
  }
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
