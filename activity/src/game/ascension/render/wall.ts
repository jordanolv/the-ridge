import type { Hold, Ledge, Level, ZoneId } from '../../../../../src/features/ascension/game/level';
import { zoneAt } from '../../../../../src/features/ascension/game/level';
import { sx, sy, visibleBottom, visibleTop, type View } from './camera';
import { clamp01, css, mix, noise1, rgb, seeded, shade, smooth, type Rgb } from './color';
import { ambienceAt } from './palette';

const TILE = 256;
const HOLD_SIZE = 1.3;

interface Patch {
  x: number;
  y: number;
  rx: number;
  ry: number;
  kind: 'moss' | 'snow' | 'lichen' | 'pine' | 'streak';
}

function rockTile(seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const rng = seeded(seed);
  ctx.fillStyle = '#c9c9c9';
  ctx.fillRect(0, 0, TILE, TILE);

  const wrapped = (draw: (ox: number, oy: number) => void) => {
    for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) draw(ox, oy);
  };

  for (let i = 0; i < 26; i++) {
    const x = rng() * TILE;
    const y = rng() * TILE;
    const r = 18 + rng() * 46;
    const light = rng() < 0.5;
    wrapped((ox, oy) => {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, light ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const y = rng() * TILE;
    const slope = -0.35 + rng() * 0.2;
    ctx.strokeStyle = `rgba(0,0,0,${0.05 + rng() * 0.06})`;
    ctx.lineWidth = 3 + rng() * 6;
    wrapped((ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(ox, y + oy);
      ctx.lineTo(TILE + ox, y + oy + slope * TILE);
      ctx.stroke();
    });
  }

  for (let i = 0; i < 7; i++) {
    let x = rng() * TILE;
    let y = rng() * TILE;
    const points: [number, number][] = [[x, y]];
    for (let j = 0; j < 6; j++) {
      x += -10 + rng() * 20;
      y += 6 + rng() * 14;
      points.push([x, y]);
    }
    wrapped((ox, oy) => {
      ctx.strokeStyle = 'rgba(20,20,28,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      points.forEach(([px, py], k) => (k === 0 ? ctx.moveTo(px + ox, py + oy) : ctx.lineTo(px + ox, py + oy)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      points.forEach(([px, py], k) => (k === 0 ? ctx.moveTo(px + ox + 1.2, py + oy) : ctx.lineTo(px + ox + 1.2, py + oy)));
      ctx.stroke();
    });
  }

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() < 0.5 ? `rgba(0,0,0,${0.06 + rng() * 0.12})` : `rgba(255,255,255,${0.06 + rng() * 0.14})`;
    ctx.fillRect(rng() * TILE, rng() * TILE, 1 + rng() * 2, 1 + rng() * 2);
  }
  return canvas;
}

function patchesFor(level: Level): Patch[] {
  const rng = seeded(level.seed + 99);
  const patches: Patch[] = [];
  const zone = (y: number): ZoneId => zoneAt(level, y).id;
  for (let y = 20; y < level.height + 60; y += 34) {
    const z = zone(y);
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      const x = -50 + rng() * (level.width + 100);
      const r = 4 + rng() * 10;
      const kind: Patch['kind'] = z === 'forest' ? (rng() < 0.7 ? 'moss' : 'lichen') : z === 'rock' ? (rng() < 0.6 ? 'lichen' : 'moss') : rng() < 0.75 ? 'snow' : 'streak';
      const size = kind === 'snow' ? 2.2 : 1;
      patches.push({ x, y: y + rng() * 30, rx: r * size * (1.2 + rng()), ry: r * size * (0.5 + rng() * 0.4), kind });
    }
    if (z === 'forest' && rng() < 0.55) {
      const side = rng() < 0.5 ? -1 : 1;
      patches.push({ x: side < 0 ? -30 - rng() * 30 : level.width + 30 + rng() * 30, y: y + rng() * 30, rx: 10 + rng() * 10, ry: 22 + rng() * 22, kind: 'pine' });
    }
  }
  return patches;
}

function pineShape(ctx: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  const w = h * 0.34;
  ctx.moveTo(x, y - h);
  for (let tier = 0; tier < 3; tier++) {
    const ty = y - h + ((tier + 1) * h) / 3.2;
    const tw = w * (0.45 + tier * 0.3);
    ctx.lineTo(x + tw, ty);
    ctx.lineTo(x + tw * 0.45, ty);
  }
  ctx.lineTo(x + w, y);
  ctx.lineTo(x - w, y);
  for (let tier = 2; tier >= 0; tier--) {
    const ty = y - h + ((tier + 1) * h) / 3.2;
    const tw = w * (0.45 + tier * 0.3);
    ctx.lineTo(x - tw * 0.45, ty);
    ctx.lineTo(x - tw, ty);
  }
  ctx.closePath();
}

/** Congère posée sur une aspérité : dessus arrondi, dessous plat, ombre portée. */
function drift(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = 'rgba(20,30,60,0.22)';
  ctx.fillRect(x - w * 0.9, y + 1, w * 1.8, Math.max(1.5, h * 0.35));
  ctx.fillStyle = 'rgba(240,246,255,0.78)';
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x - w * 0.6, y - h * 1.1, x - w * 0.1, y - h);
  ctx.quadraticCurveTo(x + w * 0.5, y - h * 1.3, x + w, y);
  ctx.closePath();
  ctx.fill();
}

export interface WallOverlay {
  reachable: ReadonlySet<number>;
  checkpoint: number;
  time: number;
  wind: number;
  flagAvatar: CanvasImageSource | null;
}

export class WallRenderer {
  private readonly pattern: CanvasPattern;
  private readonly patches: Patch[];

  constructor(private readonly level: Level, ctx: CanvasRenderingContext2D) {
    this.pattern = ctx.createPattern(rockTile(level.seed), 'repeat')!;
    this.patches = patchesFor(level);
  }

  edges(y: number): [number, number] {
    const { level } = this;
    const seed = level.seed;
    let left = -34 - 28 * noise1(seed, y / 190) - 12 * noise1(seed + 1, y / 50);
    let right = level.width + 34 + 28 * noise1(seed + 2, y / 170) + 12 * noise1(seed + 3, y / 46);
    const k = smooth(clamp01((y - (level.height - 460)) / 460));
    if (k > 0) {
      left = left + (level.summit.x1 - 16 - left) * k;
      right = right + (level.summit.x2 + 16 - right) * k;
    }
    return [left, right];
  }

  draw(ctx: CanvasRenderingContext2D, view: View, overlay: WallOverlay): void {
    const { level } = this;
    const bottom = Math.max(-80, visibleBottom(view) - 30);
    const top = Math.min(level.height + 140, visibleTop(view) + 30);
    if (top > bottom) {
      this.rock(ctx, view, bottom, top);
      this.features(ctx, view, bottom, top);
      this.decor(ctx, view, bottom, top);
      for (const ledge of level.ledges) if (ledge.y > bottom - 20 && ledge.y < top + 20) this.ledge(ctx, view, ledge, overlay);
      this.holds(ctx, view, bottom, top, overlay.reachable);
    }
    if (visibleBottom(view) < 10) this.ground(ctx, view);
  }

  private silhouette(ctx: CanvasRenderingContext2D, view: View, bottom: number, top: number): void {
    const { level } = this;
    const step = 14;
    const peakTop = level.height + 110;
    const end = Math.min(top, peakTop);
    ctx.beginPath();
    const right: [number, number][] = [];
    for (let y = bottom; y <= end; y += step) {
      const [l, r] = this.edges(y);
      if (y > level.height) {
        const k = clamp01((y - level.height) / (peakTop - level.height));
        const mid = (level.summit.x1 + level.summit.x2) / 2;
        const lx = l + (mid - 6 - l) * k;
        const rx = r + (mid + 6 - r) * k;
        ctx.lineTo(sx(view, lx), sy(view, y));
        right.push([rx, y]);
      } else {
        if (y === bottom) ctx.moveTo(sx(view, l), sy(view, y));
        else ctx.lineTo(sx(view, l), sy(view, y));
        right.push([r, y]);
      }
    }
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(sx(view, right[i][0]), sy(view, right[i][1]));
    ctx.closePath();
  }

  private rock(ctx: CanvasRenderingContext2D, view: View, bottom: number, top: number): void {
    const { level } = this;
    this.silhouette(ctx, view, bottom, top);
    ctx.save();
    ctx.clip();
    const textureScale = view.scale * 0.85;
    this.pattern.setTransform(new DOMMatrix().translate(view.originX, sy(view, 0)).scale(textureScale));
    ctx.fillStyle = this.pattern;
    ctx.fillRect(0, 0, view.width, view.height);

    const tint = ctx.createLinearGradient(0, sy(view, bottom), 0, sy(view, top));
    const snowTint = ctx.createLinearGradient(0, sy(view, bottom), 0, sy(view, top));
    for (let i = 0; i <= 6; i++) {
      const y = bottom + ((top - bottom) * i) / 6;
      const ambience = ambienceAt(level.zones, y);
      tint.addColorStop(i / 6, css(ambience.rock));
      snowTint.addColorStop(i / 6, css(rgb('#f2f6ff'), ambience.snow * 0.28));
    }
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = snowTint;
    ctx.fillRect(0, 0, view.width, view.height);

    const side = ctx.createLinearGradient(sx(view, -70), 0, sx(view, level.width + 70), 0);
    side.addColorStop(0, 'rgba(255,240,220,0.16)');
    side.addColorStop(0.18, 'rgba(255,255,255,0)');
    side.addColorStop(0.78, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(10,10,30,0.42)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.restore();

    this.silhouette(ctx, view, bottom, top);
    ctx.strokeStyle = 'rgba(10,12,30,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private features(ctx: CanvasRenderingContext2D, view: View, bottom: number, top: number): void {
    const s = view.scale;
    for (const f of this.level.features) {
      if (f.y2 < bottom || f.y1 > top) continue;
      const x1 = sx(view, f.x1);
      const x2 = sx(view, f.x2);
      const yTop = sy(view, f.y2);
      const yBottom = sy(view, f.y1);
      if (f.kind === 'chimney') {
        const g = ctx.createLinearGradient(x1, 0, x2, 0);
        g.addColorStop(0, 'rgba(255,255,255,0.12)');
        g.addColorStop(0.18, 'rgba(8,8,20,0.55)');
        g.addColorStop(0.5, 'rgba(4,4,14,0.72)');
        g.addColorStop(0.82, 'rgba(8,8,20,0.55)');
        g.addColorStop(1, 'rgba(0,0,0,0.25)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x1, yTop - 10 * s, x2 - x1, yBottom - yTop + 20 * s, 10 * s);
        ctx.fill();
      } else if (f.kind === 'overhang') {
        const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
        g.addColorStop(0, 'rgba(0,0,10,0.5)');
        g.addColorStop(1, 'rgba(0,0,10,0.08)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x1 - 6 * s, yBottom);
        ctx.quadraticCurveTo(x1 - 22 * s, (yTop + yBottom) / 2, x1 - 14 * s, yTop);
        ctx.lineTo(x2 + 14 * s, yTop);
        ctx.quadraticCurveTo(x2 + 22 * s, (yTop + yBottom) / 2, x2 + 6 * s, yBottom);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x1 - 14 * s, yTop - 5 * s, x2 - x1 + 28 * s, 4 * s);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x1 - 14 * s, yTop - 1 * s, x2 - x1 + 28 * s, 5 * s);
      } else if (f.kind === 'crack') {
        ctx.strokeStyle = 'rgba(6,6,18,0.6)';
        ctx.lineWidth = 3 * s;
        ctx.beginPath();
        const steps = Math.max(2, Math.round((f.x2 - f.x1) / 14));
        for (let i = 0; i <= steps; i++) {
          const x = f.x1 + ((f.x2 - f.x1) * i) / steps;
          const y = f.y1 + (f.y2 - f.y1) * (i / steps) + (noise1(i, x) - 0.5) * 10;
          if (i === 0) ctx.moveTo(sx(view, x), sy(view, y));
          else ctx.lineTo(sx(view, x), sy(view, y));
        }
        ctx.stroke();
      } else {
        const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x1 - 26 * s, yTop, x2 - x1 + 52 * s, yBottom - yTop);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1.2 * s;
        ctx.setLineDash([3 * s, 5 * s]);
        ctx.beginPath();
        ctx.moveTo((x1 + x2) / 2, yBottom - 12 * s);
        ctx.lineTo((x1 + x2) / 2, yTop + 12 * s);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  private decor(ctx: CanvasRenderingContext2D, view: View, bottom: number, top: number): void {
    const s = view.scale;
    for (const patch of this.patches) {
      if (patch.y < bottom - 60 || patch.y > top + 60) continue;
      const x = sx(view, patch.x);
      const y = sy(view, patch.y);
      if (patch.kind === 'pine') {
        ctx.fillStyle = '#16302a';
        ctx.beginPath();
        pineShape(ctx, x, y, patch.ry * 2 * s);
        ctx.fill();
        continue;
      }
      if (patch.kind === 'streak') {
        const g = ctx.createLinearGradient(0, y - patch.rx * 3 * s, 0, y + patch.rx * 3 * s);
        g.addColorStop(0, 'rgba(200,240,255,0)');
        g.addColorStop(0.5, 'rgba(200,240,255,0.32)');
        g.addColorStop(1, 'rgba(200,240,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 4 * s, y - patch.rx * 3 * s, 8 * s, patch.rx * 6 * s);
        continue;
      }
      if (patch.kind === 'snow') {
        drift(ctx, x, y, patch.rx * s, patch.ry * 0.45 * s);
        continue;
      }
      ctx.fillStyle = patch.kind === 'moss' ? 'rgba(70,112,60,0.42)' : 'rgba(176,186,120,0.22)';
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * patch.rx * 0.6 * s;
        const oy = (k === 1 ? -0.35 : 0.15) * patch.ry * s;
        ctx.moveTo(x + ox + patch.rx * 0.7 * s, y + oy);
        ctx.ellipse(x + ox, y + oy, patch.rx * 0.7 * s, patch.ry * (k === 1 ? 1 : 0.75) * s, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private ledge(ctx: CanvasRenderingContext2D, view: View, ledge: Ledge, overlay: WallOverlay): void {
    const s = view.scale;
    const zone = zoneAt(this.level, ledge.y).id;
    const ambience = ambienceAt(this.level.zones, ledge.y);
    const x1 = sx(view, ledge.x1 - 6);
    const x2 = sx(view, ledge.x2 + 6);
    const y = sy(view, ledge.y);
    const depth = 10 * s;
    const top = shade(ambience.rock, 0.18);

    ctx.fillStyle = 'rgba(0,0,10,0.35)';
    ctx.beginPath();
    ctx.moveTo(x1 + 4 * s, y + depth);
    ctx.lineTo(x2 - 4 * s, y + depth);
    ctx.lineTo(x2 - 14 * s, y + depth + 12 * s);
    ctx.lineTo(x1 + 14 * s, y + depth + 12 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = css(shade(ambience.rockDark, -0.05));
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.lineTo(x2 - 5 * s, y + depth);
    ctx.lineTo(x1 + 5 * s, y + depth);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(top);
    ctx.fillRect(x1, y - 3 * s, x2 - x1, 4 * s);

    if (zone === 'forest') {
      ctx.fillStyle = '#4f8a4a';
      for (let x = x1 + 4 * s; x < x2 - 4 * s; x += 7 * s) {
        ctx.beginPath();
        ctx.moveTo(x, y - 2 * s);
        ctx.lineTo(x + 2 * s, y - 7 * s - (Math.sin(x) + 1) * 2 * s);
        ctx.lineTo(x + 4 * s, y - 2 * s);
        ctx.fill();
      }
    } else if (zone === 'ice' || zone === 'summit') {
      ctx.fillStyle = '#f3f7ff';
      ctx.beginPath();
      ctx.moveTo(x1 - 2 * s, y - 1 * s);
      for (let x = x1; x <= x2; x += 10 * s) ctx.lineTo(x, y - 5 * s - Math.abs(Math.sin(x * 0.07)) * 3 * s);
      ctx.lineTo(x2 + 2 * s, y - 1 * s);
      ctx.lineTo(x2 + 2 * s, y + 2 * s);
      ctx.lineTo(x1 - 2 * s, y + 2 * s);
      ctx.closePath();
      ctx.fill();
    }

    if (ledge.relay > 0) this.relay(ctx, view, ledge, ledge.id === overlay.checkpoint || ledge.relay < this.level.ledges[overlay.checkpoint].relay, overlay.time, overlay.wind);
    if (ledge.summit) this.summitFlag(ctx, view, ledge, overlay);
  }

  private relay(ctx: CanvasRenderingContext2D, view: View, ledge: Ledge, reached: boolean, time: number, wind: number): void {
    const s = view.scale;
    const x = sx(view, Math.min(ledge.x2 - 10, ledge.x1 + 16));
    const y = sy(view, ledge.y + 30);
    ctx.fillStyle = '#c9ced8';
    ctx.beginPath();
    ctx.arc(x, y, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e8ecf3';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(x, y + 4 * s, 3.2 * s, 0, Math.PI * 2);
    ctx.stroke();

    const poleTop = sy(view, ledge.y + 26);
    const px = sx(view, ledge.x2 - 12);
    ctx.strokeStyle = '#2b2f3d';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(px, sy(view, ledge.y));
    ctx.lineTo(px, poleTop);
    ctx.stroke();
    const flutter = Math.sin(time * 6 + ledge.id) * 2 * s;
    ctx.fillStyle = reached ? '#67e8f9' : '#a78bfa';
    ctx.beginPath();
    ctx.moveTo(px, poleTop);
    ctx.quadraticCurveTo(px + (7 + wind * 3) * s, poleTop + 2 * s + flutter, px + (13 + wind * 4) * s, poleTop + 3 * s + flutter);
    ctx.lineTo(px, poleTop + 8 * s);
    ctx.closePath();
    ctx.fill();
  }

  private summitFlag(ctx: CanvasRenderingContext2D, view: View, ledge: Ledge, overlay: WallOverlay): void {
    const s = view.scale;
    const mid = (ledge.x1 + ledge.x2) / 2;
    const base = sy(view, ledge.y);
    const x = sx(view, mid + 18);
    const top = sy(view, ledge.y + 64);

    ctx.fillStyle = '#5b6178';
    for (const [dx, dy, r] of [[-26, 3, 6], [-18, 4, 5], [-22, 9, 4.5], [-21, 13, 3.4]] as const) {
      ctx.beginPath();
      ctx.ellipse(sx(view, mid + dx), base - dy * s, r * s, r * 0.75 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#e6e9f2';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x, top);
    ctx.stroke();

    const w = 34 * s;
    const h = 22 * s;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#67e8f9');
    g.addColorStop(0.55, '#a78bfa');
    g.addColorStop(1, '#f472b6');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, top);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      ctx.lineTo(x + w * t, top + Math.sin(overlay.time * 5 - t * 4) * 2.5 * s * t);
    }
    for (let i = 8; i >= 0; i--) {
      const t = i / 8;
      ctx.lineTo(x + w * t, top + h + Math.sin(overlay.time * 5 - t * 4) * 2.5 * s * t);
    }
    ctx.closePath();
    ctx.fill();
    if (overlay.flagAvatar) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + w * 0.45, top + h / 2, 7 * s, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(overlay.flagAvatar, x + w * 0.45 - 7 * s, top + h / 2 - 7 * s, 14 * s, 14 * s);
      ctx.restore();
    }
  }

  private holds(ctx: CanvasRenderingContext2D, view: View, bottom: number, top: number, reachable: ReadonlySet<number>): void {
    const s = view.scale;
    for (const hold of this.level.holds) {
      if (hold.y < bottom - 10) continue;
      if (hold.y > top + 10) break;
      const x = sx(view, hold.x);
      const y = sy(view, hold.y);
      if (reachable.has(hold.id)) {
        ctx.strokeStyle = 'rgba(103,232,249,0.55)';
        ctx.lineWidth = 1.5 * s;
        ctx.beginPath();
        ctx.arc(x, y, 11 * s * HOLD_SIZE, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawHold(ctx, hold, x, y, s, ambienceAt(this.level.zones, hold.y).rockDark);
    }
  }

  private ground(ctx: CanvasRenderingContext2D, view: View): void {
    const s = view.scale;
    const y = sy(view, 0);
    const g = ctx.createLinearGradient(0, y - 6 * s, 0, view.height);
    g.addColorStop(0, '#3e6a3c');
    g.addColorStop(0.08, '#24402c');
    g.addColorStop(1, '#0e1c17');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 2 * s, view.width, view.height - y + 2 * s);
    ctx.fillStyle = '#0f221c';
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {
      const tx = ((i * 97) % 100) / 100;
      const x = tx < 0.5 ? sx(view, -60 - tx * 300) : sx(view, 480 + (tx - 0.5) * 300);
      pineShape(ctx, x, y + (8 + (i % 3) * 6) * s, (50 + (i % 4) * 16) * s);
    }
    ctx.fill();
    ctx.fillStyle = '#6b4a2e';
    const signX = sx(view, 70);
    ctx.fillRect(signX, y - 22 * s, 2.4 * s, 22 * s);
    ctx.fillStyle = '#c99a5b';
    ctx.beginPath();
    ctx.moveTo(signX - 12 * s, y - 24 * s);
    ctx.lineTo(signX + 16 * s, y - 24 * s);
    ctx.lineTo(signX + 20 * s, y - 19 * s);
    ctx.lineTo(signX + 16 * s, y - 14 * s);
    ctx.lineTo(signX - 12 * s, y - 14 * s);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawHold(ctx: CanvasRenderingContext2D, hold: Pick<Hold, 'kind'>, x: number, y: number, viewScale: number, dark: Rgb): void {
  const s = viewScale * HOLD_SIZE;
  const base = mix(dark, rgb('#2a2230'), 0.3);
  if (hold.kind === 'ice') {
    ctx.fillStyle = 'rgba(160,220,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(x - 7 * s, y - 3 * s);
    ctx.lineTo(x + 7 * s, y - 3 * s);
    ctx.lineTo(x + 2 * s, y + 10 * s);
    ctx.lineTo(x - 1 * s, y + 6 * s);
    ctx.lineTo(x - 3 * s, y + 9 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x - 6 * s, y - 3.5 * s, 12 * s, 2 * s);
    return;
  }
  ctx.fillStyle = 'rgba(0,0,10,0.35)';
  ctx.beginPath();
  ctx.ellipse(x + 1.5 * s, y + 3 * s, (hold.kind === 'crimp' ? 7 : 8.5) * s, 4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  if (hold.kind === 'jug') {
    ctx.fillStyle = css(shade(base, 0.15));
    ctx.beginPath();
    ctx.ellipse(x, y, 8 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(shade(base, 0.45));
    ctx.beginPath();
    ctx.ellipse(x - 1 * s, y - 2.2 * s, 5.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y - 2.8 * s, 3.4 * s, 1.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (hold.kind === 'crimp') {
    ctx.fillStyle = css(shade(base, 0.1));
    ctx.fillRect(x - 7 * s, y - 1.5 * s, 14 * s, 4 * s);
    ctx.fillStyle = css(shade(base, 0.55));
    ctx.fillRect(x - 7 * s, y - 2.5 * s, 14 * s, 1.6 * s);
  } else {
    ctx.fillStyle = css(shade(base, 0.25));
    ctx.beginPath();
    ctx.ellipse(x, y, 9.5 * s, 5 * s, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = css(shade(base, 0.5));
    ctx.beginPath();
    ctx.ellipse(x, y - 1 * s, 6 * s, 2 * s, 0, Math.PI, 0);
    ctx.fill();
  }
}
