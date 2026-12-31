import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { BALANCE_BANNER_HEIGHT, BALANCE_BANNER_WIDTH, BALANCE_THUMBNAIL_SIZE, MOUNTAIN_FOOT_X } from './balance-banner.layout';
import { BALANCE_BACKGROUND_PATH, balanceBannerBackground, balanceBannerRenderer, balanceThumbnailRenderer, renderBalanceBanner, renderBalanceThumbnail } from './balance-banner.renderer';

const AMOUNTS = [0, 7, 2450, 99_999, 1_234_567, 999_999_999_999];

function pixels(image: Image): Uint8ClampedArray {
  const canvas = createCanvas(BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT);
  return context.getImageData(0, 0, BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT).data;
}

function inkPixels(drawn: Uint8ClampedArray, background: Uint8ClampedArray, x0: number, x1: number): number {
  let count = 0;
  for (let y = 0; y < BALANCE_BANNER_HEIGHT; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * BALANCE_BANNER_WIDTH + x) * 4;
      const delta = Math.abs(drawn[i] - background[i]) + Math.abs(drawn[i + 1] - background[i + 1]) + Math.abs(drawn[i + 2] - background[i + 2]);
      if (delta > 150) count++;
    }
  }
  return count;
}

test('bannière du solde : JPEG 3:1, montant écrit à gauche, jamais sur la montagne, de 0 aux très grands montants', async () => {
  const background = pixels(await loadImage(readFileSync(BALANCE_BACKGROUND_PATH)));
  for (const money of AMOUNTS) {
    const jpeg = await renderBalanceBanner(money);
    assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], `${money}`);
    const image = await loadImage(jpeg);
    assert.deepEqual([image.width, image.height], [BALANCE_BANNER_WIDTH, BALANCE_BANNER_HEIGHT]);
    const drawn = pixels(image);
    assert.ok(inkPixels(drawn, background, 0, MOUNTAIN_FOOT_X) > 5_000, `${money} : montant absent`);
    assert.equal(inkPixels(drawn, background, MOUNTAIN_FOOT_X + 4, BALANCE_BANNER_WIDTH), 0, `${money} : déborde sur la montagne`);
  }
});

test('bannière du solde : le même montant sort du cache, un autre montant est redessiné', async () => {
  const render = balanceBannerRenderer(balanceBannerBackground, 2);
  const first = await render(2450);
  assert.equal(await render(2450.2), first);
  const other = await render(2451);
  assert.notEqual(other, first);
  await render(3000);
  await render(4000);
  assert.notEqual(await render(2450), first);
});

test('miniature du solde : JPEG carré 256×256 pour l écho compact, mise en cache par montant', async () => {
  for (const money of AMOUNTS) {
    const jpeg = await renderBalanceThumbnail(money);
    assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], `${money}`);
    const image = await loadImage(jpeg);
    assert.deepEqual([image.width, image.height], [BALANCE_THUMBNAIL_SIZE, BALANCE_THUMBNAIL_SIZE]);
  }
  const render = balanceThumbnailRenderer(balanceBannerBackground, 2);
  const first = await render(1234);
  assert.equal(await render(1234.4), first);
  assert.notEqual(await render(1235), first);
});
