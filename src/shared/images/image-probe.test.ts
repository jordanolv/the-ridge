import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { readImageSize, sniffImageType } from './image-probe';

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
