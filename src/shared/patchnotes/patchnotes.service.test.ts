import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadPatchnotes, patchnotesPaths } from './patchnotes.service';

test('loadPatchnotes lit directement la source réelle de /patchnote sans divergence', async () => {
  const [srcPath] = patchnotesPaths();
  const expected = JSON.parse(await fs.readFile(srcPath, 'utf-8'));
  const loaded = await loadPatchnotes();

  assert.ok(loaded.length > 0);
  assert.deepEqual(loaded, expected);
  assert.equal(path.basename(srcPath), 'patchnotes.json');
  assert.doesNotMatch(JSON.stringify(loaded).toLowerCase(), /\btcg\b|overlay/);
});
