import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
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

export function renderSkinPreview(skin: AscensionSkin, price: number): Buffer {
  ensureFonts();
  const canvas = createCanvas(1080, 540);
  const ctx = canvas.getContext('2d');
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
  ctx.font = '32px ShopBold';
  ctx.fillStyle = '#83e7fa';
  ctx.fillText('ASCENSION   /   SKIN', 60, 151);
  ctx.font = '112px ShopDisplay';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(skin.name.toUpperCase(), 56, 294, 440);
  ctx.font = '48px ShopBold';
  ctx.fillStyle = '#ffda80';
  ctx.fillText(`${price} RC`, 60, 393, 218);
  ctx.beginPath();
  ctx.roundRect(302, 342, 146, 66, 33);
  ctx.fill();
  ctx.font = '34px ShopBold';
  ctx.fillStyle = '#102339';
  ctx.fillText('À vie', 335, 386);
  for (const x of [638, 908]) {
    ctx.save();
    ctx.translate(x, 58);
    ctx.scale(8.2, 8.2);
    if (x === 638) drawClimberFront(ctx, skin.look, 1);
    else drawClimberBack(ctx, skin.look, { kind: 'stand', time: 1, tools: false, facing: 1 });
    ctx.restore();
  }
  return canvas.toBuffer('image/png');
}
