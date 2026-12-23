import { clamp01, css, hash, mix, noise1, rgb, seeded, smooth, type Rgb } from './color';
import type { Ambience } from './palette';

interface Layer {
  seed: number;
  base: number;
  amplitude: number;
  /** Descente de la couche quand on monte : part de la hauteur d'écran sur toute l'ascension. */
  sink: number;
  /** Descente supplémentaire par pixel grimpé, pour les plans proches qui défilent vite. */
  sinkPerPixel: number;
  wavelength: number;
  peaky: boolean;
  color: Rgb;
  haze: number;
  snow: number;
  trees: number;
}

const LAYERS: Layer[] = [
  { seed: 11, base: 0.6, amplitude: 0.3, sink: 0.5, sinkPerPixel: 0, wavelength: 150, peaky: true, color: rgb('#8fa3cc'), haze: 0.5, snow: 0.55, trees: 0 },
  { seed: 23, base: 0.7, amplitude: 0.22, sink: 0.95, sinkPerPixel: 0, wavelength: 110, peaky: true, color: rgb('#4e6194'), haze: 0.32, snow: 0.35, trees: 0 },
  { seed: 37, base: 0.84, amplitude: 0.11, sink: 1.5, sinkPerPixel: 0.05, wavelength: 90, peaky: false, color: rgb('#27464f'), haze: 0.22, snow: 0, trees: 0.6 },
  { seed: 41, base: 0.95, amplitude: 0.05, sink: 1.8, sinkPerPixel: 0.16, wavelength: 160, peaky: false, color: rgb('#1d3436'), haze: 0.12, snow: 0, trees: 0.25 },
  { seed: 53, base: 1.04, amplitude: 0.08, sink: 2, sinkPerPixel: 0.42, wavelength: 70, peaky: false, color: rgb('#11211f'), haze: 0, snow: 0, trees: 1 },
];

const STAR_COUNT = 70;

function ridgeHeight(layer: Layer, u: number): number {
  const n = noise1(layer.seed, u / layer.wavelength) * 0.65 + noise1(layer.seed + 1, u / (layer.wavelength / 3)) * 0.35;
  return layer.peaky ? 1 - Math.abs(2 * n - 1) : n;
}

function pine(ctx: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  const w = h * 0.36;
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w * 0.55, y - h * 0.55);
  ctx.lineTo(x + w * 0.3, y - h * 0.55);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x - w, y);
  ctx.lineTo(x - w * 0.3, y - h * 0.55);
  ctx.lineTo(x - w * 0.55, y - h * 0.55);
  ctx.closePath();
}

export class Scenery {
  private stars: { x: number; y: number; r: number; twinkle: number }[];

  constructor(private readonly seed: number) {
    const rng = seeded(seed * 31 + 7);
    this.stars = Array.from({ length: STAR_COUNT }, () => ({ x: rng(), y: rng() * 0.55, r: 0.4 + rng() * 1.1, twinkle: rng() * 6.28 }));
  }

  /** `progress` va de 0 (pied de la voie) à 1 (sommet). */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, ambience: Ambience, progress: number, climbedPx: number, time: number): void {
    this.sky(ctx, width, height, ambience, progress, time);
    LAYERS.forEach((layer, index) => {
      this.layer(ctx, width, height, layer, ambience, progress, climbedPx);
      if (index === 1) this.cloudSea(ctx, width, height, ambience, progress, time);
    });
  }

  private sky(ctx: CanvasRenderingContext2D, width: number, height: number, ambience: Ambience, progress: number, time: number): void {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, css(ambience.skyTop));
    gradient.addColorStop(0.55, css(ambience.skyMid));
    gradient.addColorStop(0.9, css(ambience.horizon));
    gradient.addColorStop(1, css(mix(ambience.horizon, ambience.skyMid, 0.3)));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const sunY = height * (0.66 - progress * 0.1);
    const glow = ctx.createRadialGradient(width * 0.72, sunY, 0, width * 0.72, sunY, height * 0.55);
    glow.addColorStop(0, css(rgb('#fff1c9'), 0.55));
    glow.addColorStop(0.18, css(ambience.horizon, 0.35));
    glow.addColorStop(1, css(ambience.horizon, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const night = clamp01((progress - 0.62) / 0.3);
    if (night > 0) {
      ctx.fillStyle = '#ffffff';
      for (const star of this.stars) {
        ctx.globalAlpha = night * (0.45 + 0.4 * Math.sin(time * 1.7 + star.twinkle)) * (1 - star.y);
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const birds = 1 - clamp01(progress / 0.3);
    if (birds > 0) {
      ctx.strokeStyle = css(rgb('#1b1f3a'), 0.55 * birds);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const bx = ((time * (12 + i * 3) + hash(this.seed, i) * width) % (width + 80)) - 40;
        const by = height * (0.22 + hash(this.seed, i + 9) * 0.18) + Math.sin(time * 0.8 + i) * 6;
        const flap = Math.sin(time * 7 + i * 2) * 3;
        ctx.moveTo(bx - 6, by - flap);
        ctx.quadraticCurveTo(bx - 2, by - 3, bx, by);
        ctx.quadraticCurveTo(bx + 2, by - 3, bx + 6, by - flap);
      }
      ctx.stroke();
    }
  }

  private layer(ctx: CanvasRenderingContext2D, width: number, height: number, layer: Layer, ambience: Ambience, progress: number, climbedPx: number): void {
    const offset = progress * height * layer.sink + climbedPx * layer.sinkPerPixel;
    const base = height * layer.base + offset;
    const amplitude = height * layer.amplitude;
    if (base - amplitude > height) return;

    const color = mix(layer.color, ambience.haze, layer.haze);
    const step = 8;
    const ridge: [number, number][] = [];
    for (let x = -step; x <= width + step; x += step) ridge.push([x, base - amplitude * ridgeHeight(layer, x - width / 2)]);

    ctx.beginPath();
    ctx.moveTo(-step, height + 2);
    for (const [x, y] of ridge) ctx.lineTo(x, y);
    ctx.lineTo(width + step, height + 2);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, base - amplitude, 0, base + amplitude * 0.6);
    fill.addColorStop(0, css(color));
    fill.addColorStop(1, css(mix(color, ambience.skyTop, 0.35)));
    ctx.fillStyle = fill;
    ctx.fill();

    const snow = layer.snow * (0.6 + ambience.snow * 0.4);
    if (snow > 0) {
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-step, base - amplitude * 1.2);
      for (const [x] of ridge) ctx.lineTo(x, base - amplitude * (0.62 - snow * 0.25) + (noise1(layer.seed + 5, x / 9) - 0.5) * amplitude * 0.18);
      ctx.lineTo(width + step, base - amplitude * 1.2);
      ctx.closePath();
      ctx.fillStyle = css(mix(rgb('#f4f7ff'), ambience.horizon, 0.12), 0.92);
      ctx.fill();
      ctx.restore();
    }

    if (layer.trees > 0) {
      ctx.beginPath();
      const size = amplitude * (layer.sinkPerPixel > 0.3 ? 1.1 : 0.34);
      ridge.forEach(([x, y], i) => {
        if (hash(layer.seed + 3, i) > layer.trees) return;
        pine(ctx, x + hash(layer.seed, i) * step, y + size * 0.25, size * (0.6 + hash(layer.seed + 7, i) * 0.6));
      });
      ctx.fillStyle = css(mix(color, rgb('#000000'), 0.25));
      ctx.fill();
    }
  }

  private cloudSea(ctx: CanvasRenderingContext2D, width: number, height: number, ambience: Ambience, progress: number, time: number): void {
    const alpha = smooth(clamp01((progress - 0.45) / 0.25));
    if (alpha <= 0) return;
    const top = height * (0.86 + 0.1 * (1 - alpha)) + progress * height * 0.2;
    const white = mix(rgb('#ffffff'), ambience.horizon, 0.25);
    const band = ctx.createLinearGradient(0, top - 30, 0, top + 60);
    band.addColorStop(0, css(white, 0));
    band.addColorStop(0.4, css(white, 0.85 * alpha));
    band.addColorStop(1, css(white, 0.95 * alpha));
    ctx.fillStyle = band;
    ctx.fillRect(0, top - 30, width, height - top + 30);
    ctx.fillStyle = css(white, 0.9 * alpha);
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const x = ((i / 14) * (width + 120) + time * 4) % (width + 120) - 60;
      const r = 26 + hash(this.seed + 2, i) * 30;
      ctx.moveTo(x - r, top + 6);
      ctx.arc(x, top + 6, r, Math.PI, 0);
    }
    ctx.fill();
  }
}
