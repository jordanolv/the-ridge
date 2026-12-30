import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { identifyUnsupportedImage, readImageSize, sniffImageType } from './image-probe';

const encode = (width: number, height: number, mime: 'image/jpeg' | 'image/png' | 'image/webp') => createCanvas(width, height).toBuffer(mime as 'image/png');

test('dimensions lues dans l’en-tête des JPEG, PNG et WebP sans décoder', () => {
  for (const mime of ['image/jpeg', 'image/png', 'image/webp'] as const) {
    const image = encode(641, 913, mime);
    assert.equal(sniffImageType(image), mime);
    assert.deepEqual(readImageSize(image), { width: 641, height: 913 }, mime);
  }
});

test('SVG, HTML, fichier vide ou JPEG tronqué : ni type ni dimensions', () => {
  for (const data of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('<html>'), Buffer.alloc(0)]) {
    assert.equal(sniffImageType(data), null);
    assert.equal(readImageSize(data), null);
  }
  assert.equal(readImageSize(encode(700, 700, 'image/jpeg').subarray(0, 40)), null);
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
  assert.equal(identifyUnsupportedImage(encode(700, 700, 'image/jpeg')), null);
});
