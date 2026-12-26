import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { TCG_IMAGE_MAX_BYTES } from '../tcg.types';
import { tcgIllustrationImages } from './tcg-illustration.images';
import { SimulatedIllustrationProvider } from './tcg-illustration-simulated.provider';

function syntheticJpegWithGps(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#3b82f6';
  context.fillRect(0, 0, width, height);
  const jpeg = canvas.toBuffer('image/jpeg');
  const tiff = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('GPS-FICTIF-45.83N-6.86E')]);
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

test('photo de référence : orientation appliquée, EXIF retiré, côté réduit à 1536 px', async () => {
  const result = await tcgIllustrationImages.normalizeReference(syntheticJpegWithGps(2400, 1200));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.image.contentType, 'image/jpeg');
  assert.deepEqual([result.image.width, result.image.height], [768, 1536]);
  assert.equal(result.image.data.includes(Buffer.from('GPS-FICTIF')), false);
  assert.equal(result.image.data.includes(Buffer.from('Exif\0\0', 'latin1')), false);
});

test('photo de référence : SVG, fichier vide ou trop lourd refusés', async () => {
  assert.equal((await tcgIllustrationImages.normalizeReference(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).ok, false);
  assert.equal((await tcgIllustrationImages.normalizeReference(Buffer.alloc(0))).ok, false);
  const heavy = await tcgIllustrationImages.normalizeReference(Buffer.alloc(11 * 1024 * 1024));
  assert.equal(heavy.ok === false && heavy.status, 413);
});

test('illustration validée : convertie en WebP sous 2 Mo pour la carte', async () => {
  const provider = new SimulatedIllustrationProvider();
  const { name } = await provider.createBatch({ displayName: 'essai', model: 'simulé', requests: [{ key: 'k', prompt: '', references: [], aspectRatio: '2:3', imageSize: '1K' }] });
  assert.equal((await provider.getBatch(name, ['k'])).state, 'running');
  const [result] = (await provider.getBatch(name, ['k'])).results!;
  const inspected = await tcgIllustrationImages.inspect(result.image!.data);
  assert.equal(inspected.ok && inspected.image.height, 768);
  const asset = await tcgIllustrationImages.toCardAsset(result.image!.data);
  assert.equal(asset.ok, true);
  if (!asset.ok) return;
  assert.equal(asset.image.contentType, 'image/webp');
  assert.ok(asset.image.data.length <= TCG_IMAGE_MAX_BYTES);
  assert.equal(asset.image.data.subarray(8, 12).toString('latin1'), 'WEBP');
});
