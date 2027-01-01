import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CHARACTERS, LEGACY_CHARACTERS } from '../../features/ascension/characters';
import { renderClimberBust } from './climber-bust.renderer';

test('PNG 128 × 128 distincts, fond transparent, tête et torse visibles', async () => {
  const images = new Set<string>();
  for (const { look } of [...CHARACTERS, ...LEGACY_CHARACTERS]) {
    const png = renderClimberBust(look);
    const image = await loadImage(png);
    assert.deepEqual([image.width, image.height], [128, 128]);
    const ctx = createCanvas(128, 128).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    assert.equal(alpha(0, 0), 0);
    assert.equal(alpha(64, 50), 255);
    assert.equal(alpha(64, 120), 255);
    assert.ok(!images.has(png.toString('base64')));
    images.add(png.toString('base64'));
  }
});
