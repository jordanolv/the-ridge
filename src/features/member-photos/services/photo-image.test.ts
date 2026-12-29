import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readImageSize } from '../../../shared/images/image-probe';
import { exifSegment, withSegments } from '../../../shared/images/testing/jpeg-samples';
import { photoFixture, pngHeaderClaiming, quadrantJpeg, samplePhoto, sampleJpegWithGps } from '../testing/photo-samples';
import { describePhotoDiagnostic, type PhotoDiagnostic } from './photo-diagnostics';
import { DECODER_UNAVAILABLE, memberPhotoSanitizer, sanitizeMemberPhoto, UNREADABLE_PHOTO } from './photo-image';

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

async function cornerColors(data: Buffer, width: number, height: number): Promise<number[][]> {
  const image = await loadImage(data);
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, width, height);
  const inset = 12;
  return [[inset, inset], [width - inset, inset], [inset, height - inset], [width - inset, height - inset]].map(([x, y]) =>
    Array.from(context.getImageData(x, y, 1, 1).data.subarray(0, 3)),
  );
}

const close = (actual: number[][], expected: number[][]) =>
  actual.every((pixel, corner) => pixel.every((channel, index) => Math.abs(channel - expected[corner][index]) < 48));

test('orientations EXIF 1 à 8 (Intel et Motorola) : même image que celle que Skia oriente lui-même', async () => {
  const plain = quadrantJpeg(900, 640);
  for (const byteOrder of ['II', 'MM'] as const) {
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const original = withSegments(plain, exifSegment(orientation, byteOrder));
      const reference = await loadImage(original);
      const result = await sanitizeMemberPhoto(original);
      assert.equal(result.ok, true, `${byteOrder} ${orientation}`);
      if (result.ok === false) continue;
      assert.deepEqual([result.data.width, result.data.height], [reference.width, reference.height], `${byteOrder} ${orientation}`);
      const expected = await cornerColors(original, reference.width, reference.height);
      const actual = await cornerColors(result.data.data, result.data.width, result.data.height);
      assert.ok(close(actual, expected), `${byteOrder} ${orientation} : ${JSON.stringify(actual)} au lieu de ${JSON.stringify(expected)}`);
    }
  }
});

test('photo de téléphone en 4032 × 3024 tenue en portrait (EXIF 6, GPS) : 1536 × 2048, plus aucun EXIF', async () => {
  const result = await sanitizeMemberPhoto(sampleJpegWithGps(4032, 3024));
  assert.equal(result.ok, true);
  if (result.ok === false) return;
  assert.deepEqual([result.data.width, result.data.height], [1536, 2048]);
  assert.equal(result.data.data.includes(Buffer.from('GPS-FICTIF')), false);
  assert.equal(result.data.data.includes(Buffer.from('Exif\0\0', 'latin1')), false);
});

test('fichiers de téléphone synthétiques : JPEG progressif, MPF, CMYK, PNG 16 bits et palette, WebP VP8X et sans perte', async () => {
  const expected: Record<string, [number, number]> = {
    'phone-progressive-exif6.jpg': [900, 1200],
    'phone-mpf-gainmap.jpg': [900, 1200],
    'cmyk.jpg': [900, 700],
    'gray-16bit.png': [800, 600],
    'palette.png': [800, 600],
    'vp8x-exif6.webp': [900, 1200],
    'lossless-alpha.webp': [640, 600],
  };
  for (const [name, size] of Object.entries(expected)) {
    const original = photoFixture(name);
    const result = await sanitizeMemberPhoto(original);
    assert.equal(result.ok, true, name);
    if (result.ok === false) continue;
    assert.deepEqual([result.data.width, result.data.height], size, name);
    assert.equal(result.data.data.subarray(0, 3).toString('hex'), 'ffd8ff', name);
    for (const marker of ['FictivePhone', 'Exif\0\0', 'lcms', 'xmpmeta']) {
      assert.equal(result.data.data.includes(Buffer.from(marker, 'latin1')), false, `${name} : ${marker}`);
    }
  }
});

test('HEIC et AVIF refusés avant tout décodage, avec le nom du format', async () => {
  const reports: PhotoDiagnostic[] = [];
  const sanitize = memberPhotoSanitizer({ report: diagnostic => reports.push(diagnostic) });
  for (const [name, label] of [['phone.heic', 'HEIC'], ['photo.avif', 'AVIF']]) {
    const result = await sanitize(photoFixture(name));
    assert.deepEqual(result, { ok: false, status: 415, error: `Format ${label} refusé : JPEG, PNG ou WebP uniquement` });
  }
  assert.deepEqual(reports.map(({ cause, format }) => [cause, format]), [['format', 'HEIC'], ['format', 'AVIF']]);
});

const fakeDecoder = (mode: string, timeoutMs = 10_000) => ({
  modulePath: path.join(__dirname, '../testing/fake-photo-decoder.process.ts'),
  execArgv: ['--require', '@swc-node/register'],
  args: [mode],
  timeoutMs,
});

test('fichier rejeté par le décodeur = refus 415 ; décodeur lent, tué ou absent = erreur interne 503', async () => {
  const cases: [string, number, PhotoDiagnostic['cause'], PhotoDiagnostic['outcome']][] = [
    ['reject', 415, 'undecodable', 'refused'],
    ['segv', 415, 'crashed', 'refused'],
    ['hang', 503, 'timeout', 'failed'],
    ['sigkill', 503, 'killed', 'failed'],
    ['exit', 503, 'no-reply', 'failed'],
  ];
  for (const [mode, status, cause, outcome] of cases) {
    const reports: PhotoDiagnostic[] = [];
    const sanitize = memberPhotoSanitizer({ decoder: fakeDecoder(mode, mode === 'hang' ? 500 : 10_000), report: diagnostic => reports.push(diagnostic) });
    const result = await sanitize(sampleJpegWithGps(1200, 900));
    assert.deepEqual(result, { ok: false, status, error: status === 415 ? UNREADABLE_PHOTO : DECODER_UNAVAILABLE }, mode);
    assert.equal(reports.length, 1, mode);
    assert.equal(reports[0].cause, cause, mode);
    assert.equal(reports[0].outcome, outcome, mode);
    assert.deepEqual([reports[0].format, reports[0].width, reports[0].height], ['image/jpeg', 1200, 900], mode);
  }

  const missing = memberPhotoSanitizer({ decoder: { ...fakeDecoder('reject'), modulePath: path.join(__dirname, 'absent.process.js'), execArgv: [] } });
  assert.deepEqual(await missing(samplePhoto(700, 700)), { ok: false, status: 503, error: DECODER_UNAVAILABLE });
});

test('journal technique : ni GPS, ni appareil, ni contenu du fichier', async () => {
  const reports: PhotoDiagnostic[] = [];
  const sanitize = memberPhotoSanitizer({ report: diagnostic => reports.push(diagnostic) });
  await sanitize(sampleJpegWithGps(1200, 900).subarray(0, 700));
  await sanitize(photoFixture('phone.heic'));
  await sanitize(withSegments(samplePhoto(800, 500), exifSegment(6)));
  assert.equal(reports.length, 3);
  const logged = JSON.stringify(reports) + reports.map(describePhotoDiagnostic).join('\n');
  for (const secret of ['GPS', 'FictivePhone', 'Exif']) assert.equal(logged.includes(secret), false, secret);
  assert.equal(describePhotoDiagnostic(reports[1]), 'Format non pris en charge : HEIC, 0.0 Mo');
  assert.equal(describePhotoDiagnostic(reports[2]), 'Photo trop petite : image/jpeg, 0.0 Mo, 800×500');
  assert.equal(
    describePhotoDiagnostic({ outcome: 'failed', cause: 'timeout', format: 'image/jpeg', bytes: 3_460_000, width: 4032, height: 3024, waitedMs: 1200, durationMs: 20_004 }),
    'Délai du décodeur dépassé : image/jpeg, 3.3 Mo, 4032×3024, 20004 ms, 1200 ms d’attente',
  );
});
