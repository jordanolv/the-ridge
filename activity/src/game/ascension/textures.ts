import type * as Phaser from 'phaser';
import { createRng } from '../../../../src/features/ascension/game/rng';

export const TEXTURES = {
  rockFace: 'rock-face',
  climber: 'climber',
  climberGrip: 'climber-grip',
  climberAir: 'climber-air',
  avatar: 'avatar',
  rock: 'rock',
  dot: 'dot',
  streak: 'streak',
  flag: 'flag',
  ridgeFar: 'ridge-far',
  ridgeNear: 'ridge-near',
} as const;

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: Draw): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const texture = scene.textures.createCanvas(key, w, h)!;
  draw(texture.getContext(), w, h);
  texture.refresh();
}

const drawRockFace: Draw = (ctx, w, h) => {
  const rng = createRng(7);
  ctx.fillStyle = '#2c3352';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    const shade = 34 + Math.floor(rng() * 26);
    ctx.fillStyle = `rgba(${shade + 10}, ${shade + 14}, ${shade + 34}, ${0.25 + rng() * 0.35})`;
    ctx.fillRect(Math.floor(rng() * w), Math.floor(rng() * h), 1 + Math.floor(rng() * 3), 1 + Math.floor(rng() * 3));
  }
  ctx.strokeStyle = 'rgba(8, 10, 22, 0.55)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) {
    let x = rng() * w;
    let y = rng() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (rng() - 0.5) * 30;
      y += 10 + rng() * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
};

type Pose = 'stand' | 'grip' | 'air';

function drawClimber(pose: Pose): Draw {
  return ctx => {
    const legs = '#1e293b';
    const jacket = '#f97316';
    const pack = '#67e8f9';
    ctx.fillStyle = pack;
    ctx.fillRect(1, 15, 6, 9);
    ctx.fillStyle = jacket;
    ctx.fillRect(5, 13, 10, 10);
    ctx.fillStyle = legs;
    if (pose === 'air') {
      ctx.fillRect(5, 23, 4, 5);
      ctx.fillRect(11, 22, 4, 5);
    } else {
      ctx.fillRect(6, 23, 3, 7);
      ctx.fillRect(11, 23, 3, 7);
    }
    ctx.fillStyle = '#fdba74';
    if (pose === 'grip') {
      ctx.fillRect(14, 8, 3, 8);
      ctx.fillRect(10, 6, 3, 8);
    } else if (pose === 'air') {
      ctx.fillRect(15, 10, 3, 6);
      ctx.fillRect(2, 11, 3, 5);
    } else {
      ctx.fillRect(14, 15, 3, 7);
    }
  };
}

const drawRock: Draw = (ctx, w, h) => {
  const gradient = ctx.createRadialGradient(w * 0.35, h * 0.3, 2, w / 2, h / 2, w / 2);
  gradient.addColorStop(0, '#a8a29e');
  gradient.addColorStop(1, '#44403c');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  const points = [0.5, 0.05, 0.9, 0.25, 0.95, 0.65, 0.65, 0.95, 0.2, 0.85, 0.05, 0.45, 0.2, 0.15];
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i] * w, points[i + 1] * h);
  ctx.closePath();
  ctx.fill();
};

const drawDot: Draw = (ctx, w) => {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);
  ctx.fill();
};

const drawStreak: Draw = (ctx, w, h) => {
  const gradient = ctx.createLinearGradient(0, 0, w, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
};

const drawFlag: Draw = ctx => {
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(2, 0, 3, 48);
  ctx.fillStyle = '#a78bfa';
  ctx.beginPath();
  ctx.moveTo(5, 2);
  ctx.lineTo(34, 10);
  ctx.lineTo(5, 20);
  ctx.closePath();
  ctx.fill();
};

function drawRidge(seed: number, color: string, roughness: number): Draw {
  return (ctx, w, h) => {
    const rng = createRng(seed);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let y = h * 0.6;
    for (let x = 0; x <= w; x += 24) {
      y = Math.max(h * 0.08, Math.min(h * 0.9, y + (rng() - 0.5) * roughness));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
}

export function drawAvatarCanvas(image: HTMLImageElement | null, name: string, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (image) {
    ctx.drawImage(image, 0, 0, size, size);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, '#a78bfa');
    gradient.addColorStop(1, '#67e8f9');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#070814';
    ctx.font = `bold ${size * 0.5}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.charAt(0).toUpperCase() || '?', size / 2, size / 2 + 2);
  }
  return canvas;
}

export function createTextures(scene: Phaser.Scene, avatar: HTMLCanvasElement): void {
  canvasTexture(scene, TEXTURES.rockFace, 256, 256, drawRockFace);
  canvasTexture(scene, TEXTURES.climber, 18, 30, drawClimber('stand'));
  canvasTexture(scene, TEXTURES.climberGrip, 18, 30, drawClimber('grip'));
  canvasTexture(scene, TEXTURES.climberAir, 18, 30, drawClimber('air'));
  canvasTexture(scene, TEXTURES.rock, 24, 24, drawRock);
  canvasTexture(scene, TEXTURES.dot, 8, 8, drawDot);
  canvasTexture(scene, TEXTURES.streak, 64, 2, drawStreak);
  canvasTexture(scene, TEXTURES.flag, 36, 48, drawFlag);
  canvasTexture(scene, TEXTURES.ridgeFar, 1024, 300, drawRidge(11, '#1a1f3d', 70));
  canvasTexture(scene, TEXTURES.ridgeNear, 1024, 300, drawRidge(23, '#12162c', 110));
  if (scene.textures.exists(TEXTURES.avatar)) scene.textures.remove(TEXTURES.avatar);
  scene.textures.addCanvas(TEXTURES.avatar, avatar);
}
