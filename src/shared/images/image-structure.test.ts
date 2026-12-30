import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { describeImageStructure } from './image-structure';
import { exifSegment, jpegSegment, withSegments } from './testing/jpeg-samples';
import { pngChunk, withPngChunks } from './testing/png-samples';

const canvas = () => createCanvas(640, 480);

test('PNG : profondeur, type, noms des blocs et fin du fichier, sans leur contenu', () => {
  const png = withPngChunks(canvas().toBuffer('image/png'), pngChunk('tEXt', Buffer.from('Comment\0secret-du-membre', 'latin1')));
  const structure = describeImageStructure(Buffer.concat([png, Buffer.from('reste')]));
  assert.match(structure, /^89504e470d0a1a0a0000000d ; 8 bits, type 6, entrelacement 0 ; IHDR,tEXt,(\w{4},)*IDAT(×\d+)?,IEND ; 5 o après IEND$/);
  assert.equal(structure.includes('secret'), false);
});

test('JPEG : composantes, segments jusqu’au scan, EOI ; WebP : blocs et taille RIFF', () => {
  const jpeg = withSegments(canvas().toBuffer('image/jpeg'), exifSegment(6), jpegSegment(0xfe, Buffer.from('secret')));
  const structure = describeImageStructure(jpeg);
  assert.match(structure, /^ffd8ffe1[0-9a-f]{16} ; 3 composantes, 8 bits ; APP1,COM,.*SOF0.*,SOS ; finit par EOI$/);
  assert.equal(structure.includes('secret') || structure.includes('GPS'), false);

  const webp = canvas().toBuffer('image/webp');
  assert.match(describeImageStructure(webp), / ; (\w{4},)*VP8L? ; taille RIFF exacte$/);
  assert.match(describeImageStructure(webp.subarray(0, 40)), /taille RIFF au-delà du fichier/);
});

test('autre format : seulement la signature', () => {
  assert.equal(describeImageStructure(Buffer.from('<svg xmlns="x"/>')), Buffer.from('<svg xmlns="').toString('hex'));
});
