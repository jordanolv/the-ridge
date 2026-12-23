import type { Level } from '../../../../../src/features/ascension/game/level';
import { sx, sy, type View } from './camera';
import { clamp01, seeded } from './color';

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  color: string;
}

interface CloudBank {
  y: number;
  puffs: { x: number; dy: number; r: number; speed: number }[];
}

export type BurstKind = 'chalk' | 'snow' | 'pebbles';

const FLAKES = 140;
const STREAKS = 18;
const CLOUD_HALF = 140;

function cloudSprite(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

export class Weather {
  private readonly flakes: Flake[];
  private readonly streaks: { x: number; y: number; len: number; speed: number }[];
  private readonly puffs: Puff[] = [];
  private readonly banks: CloudBank[];
  private readonly sprite = cloudSprite();
  private windLevel = 0;

  constructor(level: Level) {
    const rng = seeded(level.seed + 5);
    this.flakes = Array.from({ length: FLAKES }, () => ({ x: rng(), y: rng(), r: 0.6 + rng() * 1.8, speed: 0.04 + rng() * 0.08, phase: rng() * 6.28 }));
    this.streaks = Array.from({ length: STREAKS }, () => ({ x: rng(), y: rng(), len: 30 + rng() * 70, speed: 0.6 + rng() * 0.8 }));
    this.banks = [0.34, 0.62, 0.8].map(fraction => ({
      y: level.height * fraction,
      puffs: Array.from({ length: 12 }, () => ({ x: -120 + rng() * (level.width + 240), dy: (rng() - 0.5) * CLOUD_HALF * 1.6, r: 60 + rng() * 70, speed: 4 + rng() * 8 })),
    }));
  }

  burst(kind: BurstKind, x: number, y: number): void {
    const rng = Math.random;
    const count = kind === 'pebbles' ? 7 : 10;
    for (let i = 0; i < count; i++) {
      this.puffs.push({
        x: x + (rng() - 0.5) * 8,
        y: y + (rng() - 0.5) * 6,
        vx: (rng() - 0.5) * (kind === 'pebbles' ? 60 : 40),
        vy: kind === 'pebbles' ? -20 - rng() * 60 : 8 + rng() * 24,
        life: 0,
        max: kind === 'pebbles' ? 1.2 : 0.6 + rng() * 0.4,
        r: kind === 'pebbles' ? 1.2 + rng() * 1.6 : 1.4 + rng() * 2.4,
        color: kind === 'pebbles' ? '#4a4452' : kind === 'snow' ? '#f6faff' : '#ffffff',
      });
    }
  }

  update(dt: number, wind: number): void {
    this.windLevel += (wind - this.windLevel) * Math.min(1, dt * 3);
    for (const flake of this.flakes) {
      flake.y += flake.speed * dt;
      flake.x += (Math.sin(flake.phase + flake.y * 6) * 0.01 + this.windLevel * 0.35) * dt;
      if (flake.y > 1.05) flake.y -= 1.1;
      flake.x = ((flake.x % 1.1) + 1.1) % 1.1;
    }
    for (const streak of this.streaks) {
      streak.x += Math.sign(this.windLevel || 1) * streak.speed * dt * 1.4;
      streak.x = ((streak.x % 1.3) + 1.3) % 1.3;
    }
    for (const bank of this.banks) for (const puff of bank.puffs) puff.x += puff.speed * dt;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.life += dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.vy -= (puff.color === '#4a4452' ? 400 : 20) * dt;
      if (puff.life >= puff.max) this.puffs.splice(i, 1);
    }
  }

  /** Brouillard traversé : 1 au cœur d'un banc de nuages. */
  fogAt(camY: number): number {
    let fog = 0;
    for (const bank of this.banks) fog = Math.max(fog, 1 - Math.abs(camY - bank.y) / (CLOUD_HALF * 1.8));
    return clamp01(fog);
  }

  drawWorld(ctx: CanvasRenderingContext2D, view: View, width: number): void {
    const s = view.scale;
    for (const puff of this.puffs) {
      ctx.globalAlpha = 1 - puff.life / puff.max;
      ctx.fillStyle = puff.color;
      ctx.beginPath();
      ctx.arc(sx(view, puff.x), sy(view, puff.y), puff.r * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const bank of this.banks) {
      const distance = Math.abs(view.camY - bank.y);
      if (distance > view.height / s + CLOUD_HALF * 2) continue;
      for (const puff of bank.puffs) {
        const wrapX = ((puff.x + 160) % (width / s + 320)) - 160;
        const r = puff.r * s;
        ctx.globalAlpha = 0.5;
        ctx.drawImage(this.sprite, sx(view, wrapX) - r, sy(view, bank.y + puff.dy) - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawScreen(ctx: CanvasRenderingContext2D, width: number, height: number, snow: number, gust: number, fog: number): void {
    if (snow > 0.02) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const count = Math.round(FLAKES * snow);
      for (let i = 0; i < count; i++) {
        const flake = this.flakes[i];
        ctx.globalAlpha = 0.35 + flake.r * 0.25;
        ctx.beginPath();
        ctx.arc(flake.x * width, flake.y * height, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const windy = Math.abs(this.windLevel);
    if (windy > 0.05 || gust !== 0) {
      ctx.strokeStyle = `rgba(235,245,255,${0.28 * Math.max(windy, gust !== 0 ? 0.8 : 0)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const streak of this.streaks) {
        const x = (streak.x - 0.15) * width;
        const y = streak.y * height;
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.sign(this.windLevel || 1) * streak.len, y + 2);
      }
      ctx.stroke();
    }
    if (fog > 0) {
      const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.1, width / 2, height / 2, Math.max(width, height) * 0.75);
      g.addColorStop(0, `rgba(240,244,255,${0.18 * fog})`);
      g.addColorStop(1, `rgba(240,244,255,${0.6 * fog})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
  }
}
