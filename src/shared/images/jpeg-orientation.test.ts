import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { detachJpegOrientation, orientationTransform, swapsAxes, type Orientation } from './jpeg-orientation';
import { identifyUnsupportedImage, readImageSize } from './image-probe';
import { exifSegment, jpegSegment, withSegments } from './testing/jpeg-samples';

const jpeg = () => createCanvas(640, 480).toBuffer('image/jpeg');

test('orientation EXIF lue en Intel comme en Motorola, segments APP1 retirés, le reste intact', () => {
  const plain = jpeg();
  const icc = jpegSegment(0xe2, Buffer.from('ICC_PROFILE\0fictif', 'latin1'));
  const xmp = jpegSegment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>', 'latin1'));
  for (const byteOrder of ['II', 'MM'] as const) {
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const detached = detachJpegOrientation(withSegments(plain, exifSegment(orientation, byteOrder), xmp, icc));
      assert.equal(detached.orientation, orientation, `${byteOrder} ${orientation}`);
      assert.equal(detached.data.includes(Buffer.from('GPS-FICTIF')), false);
      assert.equal(detached.data.includes(Buffer.from('xmpmeta')), false);
      assert.equal(detached.data.includes(Buffer.from('ICC_PROFILE')), true);
      assert.deepEqual(detached.data, withSegments(plain, icc));
      assert.deepEqual(readImageSize(detached.data), { width: 640, height: 480 });
    }
  }
});

test('sans EXIF, orientation hors bornes ou structure inattendue : fichier rendu tel quel', () => {
  const plain = jpeg();
  assert.equal(detachJpegOrientation(plain).data, plain);
  assert.equal(detachJpegOrientation(plain).orientation, 1);
  assert.equal(detachJpegOrientation(withSegments(plain, exifSegment(9, 'MM'))).orientation, 1);

  const truncated = withSegments(plain, exifSegment(6, 'II')).subarray(0, 30);
  assert.deepEqual(detachJpegOrientation(truncated), { data: truncated, orientation: 1 });
  const garbage = Buffer.concat([plain.subarray(0, 2), Buffer.from([0x00, 0x00]), plain.subarray(2)]);
  assert.deepEqual(detachJpegOrientation(garbage), { data: garbage, orientation: 1 });
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.deepEqual(detachJpegOrientation(png), { data: png, orientation: 1 });
});

test('chaque matrice envoie le coin haut-gauche affiché là où l’EXIF le place', () => {
  const [width, height] = [40, 30];
  const apply = ([a, b, c, d, e, f]: number[], x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
  const corners: Record<Orientation, [number, number]> = { 1: [0, 0], 2: [40, 0], 3: [40, 30], 4: [0, 30], 5: [0, 0], 6: [30, 0], 7: [30, 40], 8: [0, 40] };
  for (const [orientation, corner] of Object.entries(corners)) {
    const matrix = orientationTransform(Number(orientation) as Orientation, width, height);
    assert.deepEqual(apply(matrix, 0, 0), corner, orientation);
    const [outWidth, outHeight] = swapsAxes(Number(orientation) as Orientation) ? [height, width] : [width, height];
    for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      const [tx, ty] = apply(matrix, x, y);
      assert.ok(tx >= 0 && tx <= outWidth && ty >= 0 && ty <= outHeight, `${orientation} : (${x}, ${y}) hors du cadre`);
    }
  }
});

test('formats refusés nommés : HEIC, AVIF, GIF, BMP, TIFF', () => {
  const ftyp = (major: string, ...compatible: string[]) => {
    const box = Buffer.alloc(16 + compatible.length * 4);
    box.writeUInt32BE(box.length, 0);
    box.write(`ftyp${major}`, 4, 'latin1');
    compatible.forEach((brand, index) => box.write(brand, 16 + index * 4, 'latin1'));
    return Buffer.concat([box, Buffer.alloc(32)]);
  };
  assert.equal(identifyUnsupportedImage(ftyp('heic', 'mif1', 'heic')), 'HEIC');
  assert.equal(identifyUnsupportedImage(ftyp('mif1', 'heic')), 'HEIC');
  assert.equal(identifyUnsupportedImage(ftyp('avif', 'mif1', 'miaf')), 'AVIF');
  assert.equal(identifyUnsupportedImage(ftyp('isom', 'mp42')), null);
  assert.equal(identifyUnsupportedImage(Buffer.from('GIF89a........')), 'GIF');
  assert.equal(identifyUnsupportedImage(Buffer.from('BM............')), 'BMP');
  assert.equal(identifyUnsupportedImage(Buffer.from('II*\0..........', 'latin1')), 'TIFF');
  assert.equal(identifyUnsupportedImage(jpeg()), null);
});
