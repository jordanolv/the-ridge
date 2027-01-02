import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { drawClimberBack, drawClimberFront } from '../../../shared/ascension/climber-sprite';
import { AscensionSkin } from '../../../shared/ascension/skins';
import { DISPLAY_FONT_FILE, fontPath } from '../../../shared/visual-identity/fonts';

let fontsRegistered = false;

function ensureFonts(): void {
  if (fontsRegistered) return;
  if (!GlobalFonts.registerFromPath(fontPath(DISPLAY_FONT_FILE), 'ShopDisplay')) {
    throw new Error(`Police ${DISPLAY_FONT_FILE} illisible`);
  }
  if (!GlobalFonts.registerFromPath(fontPath('Roboto-Bold.ttf'), 'ShopBold')) {
    throw new Error('Police Roboto-Bold.ttf illisible');
  }
  fontsRegistered = true;
}

export interface AnnouncedSkin {
  skin: AscensionSkin;
  price: number;
}

function drawBackdrop(ctx: SKRSContext2D): void {
  const sky = ctx.createRadialGradient(790, 225, 20, 790, 225, 720);
  sky.addColorStop(0, '#38748b');
  sky.addColorStop(0.65, '#122b45');
  sky.addColorStop(1, '#091625');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1080, 540);
  ctx.fillStyle = '#d7faff88';
  for (let i = 1; i < 95; i++) {
    ctx.fillRect((i * 137) % 1080, (i * i * 31) % 370, i % 4, i % 4);
  }
  function ridge(color: string, heights: number[]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 540);
    heights.forEach((y, i) => ctx.lineTo(i * 1080 / (heights.length - 1), y));
    ctx.lineTo(1080, 540);
    ctx.fill();
  }
  ridge('#20415a', [414, 368, 412, 351, 386, 295, 340, 255, 310, 184, 256, 199, 278]);
  ridge('#10293e', [396, 432, 403, 440, 392, 423, 344, 380, 312, 396, 358, 306, 269]);
  ridge('#081828', [488, 459, 492, 432, 472, 426, 447, 411, 450, 427, 372]);
}

function drawLabel(ctx: SKRSContext2D, text: string, y: number, size: number): void {
  ctx.font = `${size}px ShopBold`;
  ctx.fillStyle = '#83e7fa';
  ctx.fillText(text, 60, y);
}

function drawNameAndPrice(ctx: SKRSContext2D, { skin, price }: AnnouncedSkin, nameY: number, nameSize: number, priceY: number, priceSize: number): void {
  ctx.font = `${nameSize}px ShopDisplay`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(skin.name.toUpperCase(), 56, nameY, 440);
  ctx.font = `${priceSize}px ShopBold`;
  ctx.fillStyle = '#ffda80';
  ctx.fillText(`${price} RC`, 60, priceY, 440);
}

function drawFigure(ctx: SKRSContext2D, x: number, y: number, scale: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  draw();
  ctx.restore();
}

export function renderSkinPreview(skin: AscensionSkin, price: number): Buffer {
  ensureFonts();
  const canvas = createCanvas(1080, 540);
  const ctx = canvas.getContext('2d');
  drawBackdrop(ctx);
  drawLabel(ctx, 'ASCENSION   /   SKIN', 151, 32);
  drawNameAndPrice(ctx, { skin, price }, 294, 112, 393, 48);
  drawFigure(ctx, 638, 58, 8.2, () => drawClimberFront(ctx, skin.look, 1));
  drawFigure(ctx, 908, 58, 8.2, () => drawClimberBack(ctx, skin.look, { kind: 'stand', time: 1, tools: false, facing: 1 }));
  return canvas.toBuffer('image/png');
}

export function renderSkinDuoPreview([first, second]: readonly [AnnouncedSkin, AnnouncedSkin]): Buffer {
  ensureFonts();
  const canvas = createCanvas(1080, 540);
  const ctx = canvas.getContext('2d');
  drawBackdrop(ctx);
  drawLabel(ctx, 'ASCENSION   /   SKINS', 122, 28);
  drawNameAndPrice(ctx, first, 214, 76, 262, 32);
  ctx.fillStyle = 'rgba(131, 231, 250, 0.28)';
  ctx.fillRect(58, 292, 310, 2);
  drawNameAndPrice(ctx, second, 384, 72, 432, 32);
  const glow = ctx.createRadialGradient(785, 454, 20, 785, 454, 230);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(540, 390, 490, 120);
  drawFigure(ctx, 668, 72, 8, () => drawClimberFront(ctx, first.skin.look, 1));
  drawFigure(ctx, 918, 72, 8, () => drawClimberFront(ctx, second.skin.look, 1));
  return canvas.toBuffer('image/png');
}
