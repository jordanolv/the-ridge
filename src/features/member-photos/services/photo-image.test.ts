import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readImageSize } from '../../../shared/images/image-probe';
import { pngHeaderClaiming, samplePhoto, sampleJpegWithGps } from '../testing/photo-samples';
import { sanitizeMemberPhoto } from './photo-image';

const refused = async (data: Buffer | null) => {
  const result = await sanitizeMemberPhoto(data);
  assert.equal(result.ok, false);
  return result.ok === false ? result : null!;
};

test('photo réencodée en JPEG : EXIF et GPS retirés, orientation appliquée, côté réduit à 2048 px', async () => {
  const result = await sanitizeMemberPhoto(sampleJpegWithGps(3000, 1500));
  assert.equal(result.ok, true);
  if (result.ok === false) return;
  assert.deepEqual([result.data.width, result.data.height], [1024, 2048]);
  assert.deepEqual(readImageSize(result.data.data), { width: 1024, height: 2048 });
  assert.equal(result.data.data.includes(Buffer.from('GPS-FICTIF')), false);
  assert.equal(result.data.data.includes(Buffer.from('Exif\0\0', 'latin1')), false);
});

test('PNG et WebP acceptés, convertis en JPEG', async () => {
  for (const format of ['png', 'webp'] as const) {
    const result = await sanitizeMemberPhoto(samplePhoto(700, 900, format));
    assert.equal(result.ok, true, format);
    if (result.ok === true) assert.equal(result.data.data.subarray(0, 3).toString('hex'), 'ffd8ff');
  }
});

test('refus clairs : vide, trop lourd, SVG, trop petit, démesuré, illisible', async () => {
  assert.equal((await refused(null)).status, 400);
  assert.equal((await refused(Buffer.alloc(11 * 1024 * 1024, 0xff))).status, 413);
  assert.equal((await refused(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status, 415);

  const small = await refused(samplePhoto(800, 500));
  assert.equal(small.status, 422);
  assert.match(small.error, /800 × 500 px/);
  assert.match(small.error, /600 px/);

  assert.equal((await refused(pngHeaderClaiming(20_000, 20_000))).status, 413);
  assert.equal((await refused(pngHeaderClaiming(7_500, 7_500))).status, 413);
  assert.equal((await refused(pngHeaderClaiming(1_000, 1_000))).status, 415);
});

test('un fichier tronqué qui fait planter le décodeur est refusé sans faire tomber le processus', async () => {
  assert.equal((await refused(samplePhoto(800, 800, 'jpeg').subarray(0, 500))).status, 415);
  assert.equal((await refused(samplePhoto(800, 800, 'webp').subarray(0, 200))).status, 415);
  assert.equal((await sanitizeMemberPhoto(samplePhoto(700, 700))).ok, true);
});
