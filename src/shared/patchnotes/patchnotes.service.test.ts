import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadPatchnotes, patchnotesPaths } from './patchnotes.service';
import { TCG_TEASER_TITLE, withoutTcgTeaser } from './testing/tcg-teaser';

test('loadPatchnotes lit directement la source réelle de /patchnote sans divergence', async () => {
  const [srcPath] = patchnotesPaths();
  const expected = JSON.parse(await fs.readFile(srcPath, 'utf-8'));
  const loaded = await loadPatchnotes();

  assert.ok(loaded.length > 0);
  assert.deepEqual(loaded, expected);
  assert.equal(path.basename(srcPath), 'patchnotes.json');
  assert.doesNotMatch(JSON.stringify(withoutTcgTeaser(loaded)).toLowerCase(), /\btcg\b|overlay/);
  const teasers = loaded.flatMap(note => note.sections.flatMap(section => section.blocks.filter(block => block.title === TCG_TEASER_TITLE)));
  assert.equal(teasers.length, 1);
  assert.doesNotMatch(JSON.stringify(teasers), /booster|échange|album|overlay/i);
});
