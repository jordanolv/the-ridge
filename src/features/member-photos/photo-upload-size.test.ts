import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoUploadSize } from './photo-upload-size';

test('réduite à 2048 px comme au stockage, jamais agrandie, jamais sous 600 px de côté', () => {
  assert.deepEqual(photoUploadSize(4032, 3024), { width: 2048, height: 1536 });
  assert.deepEqual(photoUploadSize(3024, 4032), { width: 1536, height: 2048 });
  assert.deepEqual(photoUploadSize(1254, 1254), { width: 1254, height: 1254 });
  assert.deepEqual(photoUploadSize(400, 400), { width: 400, height: 400 });
  assert.deepEqual(photoUploadSize(8000, 1000), { width: 4800, height: 600 });
});
