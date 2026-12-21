import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TCG_IMAGE_MAX_BYTES } from '../tcg.types';
import { checkTcgImage } from './tcg-image.validation';

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(32)]);

test('PNG, JPEG et WebP sont reconnus à leurs octets', () => {
  assert.deepEqual(checkTcgImage(PNG), { ok: true, contentType: 'image/png' });
  assert.deepEqual(checkTcgImage(JPEG), { ok: true, contentType: 'image/jpeg' });
  assert.deepEqual(checkTcgImage(WEBP), { ok: true, contentType: 'image/webp' });
});

test('SVG, HTML, GIF et un faux RIFF sont refusés', () => {
  const refused = [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<?xml version="1.0"?><svg/>',
    '<!doctype html><html><body>hello</body></html>',
    'GIF89a\u0001\u0000',
    'RIFF\u0000\u0000\u0000\u0000WAVEfmt ',
  ];
  for (const content of refused) {
    const result = checkTcgImage(Buffer.from(content, 'latin1'));
    assert.equal(result.ok, false, content);
    assert.equal(result.ok === false && result.status, 415);
  }
});

test('un fichier vide ou de plus de 2 Mo est refusé, 2 Mo pile passe', () => {
  assert.equal(checkTcgImage(Buffer.alloc(0)).ok, false);
  assert.equal(checkTcgImage(null).ok, false);
  const atLimit = Buffer.concat([PNG, Buffer.alloc(TCG_IMAGE_MAX_BYTES - PNG.length)]);
  assert.equal(checkTcgImage(atLimit).ok, true);
  const tooBig = Buffer.concat([atLimit, Buffer.alloc(1)]);
  assert.deepEqual(checkTcgImage(tooBig), { ok: false, status: 413, error: 'Image trop lourde (2 Mo maximum)' });
});
