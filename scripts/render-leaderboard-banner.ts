import { writeFileSync } from 'node:fs';
import { Renderer, type Node } from '@takumi-rs/core';
import sharp from 'sharp';
import { bannerPath } from '../src/shared/discord/banners';
import { ridgeFontFiles } from '../src/shared/visual-identity/fonts';
import { paperTexture, summitSticker, SUMMIT_STICKER_RATIO } from '../src/shared/visual-identity/marks';
import { box, display, image, SLANT, tag, text } from '../src/shared/visual-identity/nodes';
import { INK, PAPER } from '../src/shared/visual-identity/palette';

const WIDTH = 1200;
const HEIGHT = 360;
const STICKER_HEIGHT = 380;
const STICKER_WIDTH = Math.round(STICKER_HEIGHT * SUMMIT_STICKER_RATIO);

const banner = box(
  { position: 'relative', width: WIDTH, height: HEIGHT, backgroundColor: PAPER, overflow: 'hidden' },
  image(paperTexture(), { position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, objectFit: 'cover' }),
  image(summitSticker(), { position: 'absolute', right: -70, bottom: -28, width: STICKER_WIDTH, height: STICKER_HEIGHT }),
  box(
    { position: 'absolute', left: 48, top: 82, flexDirection: 'column', gap: 10 },
    tag('Classement du serveur', { size: 34, tilt: -3 }),
    text({ ...display(138, { lineHeight: 0.98 }), color: INK, transform: SLANT, paddingLeft: 8, letterSpacing: 1 }, 'CLASSEMENT'),
  ),
);

async function main() {
  const renderer = new Renderer();
  for (const font of ridgeFontFiles()) await renderer.registerFont(font);
  const png = await renderer.render(banner as Node, { width: WIDTH, height: HEIGHT, format: 'png' });
  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  writeFileSync(bannerPath('leaderboard'), jpeg);
  console.log(`${bannerPath('leaderboard')} : ${Math.round(jpeg.length / 1024)} Ko`);
}

void main();
