/**
 * Dépôt de photos rejoué sur le build compilé (`dist/`), comme en prod : le décodeur part de
 * `dist/.../photo-decoder.process.js` dans un `node` sans `@swc-node/register`. À lancer après `npm run build`.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { exifSegment, jpegSegment, withSegments } from '../src/shared/images/testing/jpeg-samples';
import { pngChunk, withPngChunks } from '../src/shared/images/testing/png-samples';
import { photoFixture, quadrantJpeg, samplePhoto } from '../src/features/member-photos/testing/photo-samples';
import type { PhotoDiagnostic } from '../src/features/member-photos/services/photo-diagnostics';
import type * as PhotoImage from '../src/features/member-photos/services/photo-image';

const compiled = path.join(__dirname, '../dist/features/member-photos/services/photo-image.js');
const { memberPhotoSanitizer, UNREADABLE_PHOTO } = require(compiled) as typeof PhotoImage;

const reports: PhotoDiagnostic[] = [];
const sanitize = memberPhotoSanitizer({ report: diagnostic => reports.push(diagnostic) });

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>', 'latin1');

const accepted: [string, Buffer, [number, number]][] = [
  ['JPEG 4032 × 3024, EXIF 6', withSegments(quadrantJpeg(4032, 3024), exifSegment(6, 'II')), [1536, 2048]],
  ['JPEG progressif, EXIF 6, ICC, XMP', photoFixture('phone-progressive-exif6.jpg'), [900, 1200]],
  ['JPEG MPF façon Ultra HDR', photoFixture('phone-mpf-gainmap.jpg'), [900, 1200]],
  ['JPEG CMYK', photoFixture('cmyk.jpg'), [900, 700]],
  ['PNG 16 bits', photoFixture('gray-16bit.png'), [800, 600]],
  ['WebP VP8X, EXIF 6', photoFixture('vp8x-exif6.webp'), [900, 1200]],
  ['WebP sans perte', photoFixture('lossless-alpha.webp'), [640, 600]],
  ['PNG 1254 × 1254 dont un commentaire contient « <svg »', withPngChunks(samplePhoto(1254, 1254, 'png'), pngChunk('tEXt', Buffer.concat([Buffer.from('Comment\0', 'latin1'), svg]))), [1254, 1254]],
  ['JPEG dont un commentaire contient « <svg »', withSegments(samplePhoto(1200, 900, 'jpeg'), jpegSegment(0xfe, svg)), [1200, 900]],
];

const refused: [string, Buffer, number, string][] = [
  ['HEIC', photoFixture('phone.heic'), 415, 'Format HEIC refusé : JPEG, PNG ou WebP uniquement'],
  ['AVIF', photoFixture('photo.avif'), 415, 'Format AVIF refusé : JPEG, PNG ou WebP uniquement'],
  ['JPEG coupé avant ses dimensions', photoFixture('phone-progressive-exif6.jpg').subarray(0, 900), 415, UNREADABLE_PHOTO],
  ['JPEG coupé juste après l’en-tête', samplePhoto(800, 800, 'jpeg').subarray(0, 500), 415, UNREADABLE_PHOTO],
];

(async () => {
  for (const [label, data, size] of accepted) {
    const startedAt = Date.now();
    const result = await sanitize(data);
    assert.equal(result.ok, true, `${label} : ${result.ok === false ? result.error : ''}`);
    if (result.ok === true) assert.deepEqual([result.data.width, result.data.height], size, label);
    console.log(`✔ ${label} → ${size.join(' × ')} (${Date.now() - startedAt} ms)`);
  }
  for (const [label, data, status, error] of refused) {
    assert.deepEqual(await sanitize(data), { ok: false, status, error }, label);
    console.log(`✔ ${label} → ${status}`);
  }
  assert.equal(reports.some(report => report.outcome === 'failed'), false, JSON.stringify(reports));
  console.log(`Décodeur compilé OK sous Node ${process.version}`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
