import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedBanner, loadRefugeBanner } from './refuge-banner';

test('la bannière du Refuge est le JPEG du dépôt, nommé d’après son contenu', async () => {
  const banner = await loadRefugeBanner();
  assert.match(banner.name, /^refuge-[0-9a-f]{10}\.jpg$/);
  assert.ok(banner.data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])));
});

test('lue une seule fois ; un échec est signalé une fois et le panneau continue sans bannière', async () => {
  let loads = 0;
  const ok = cachedBanner(async () => (loads++, { name: 'b.jpg', data: Buffer.from('x') }), assert.fail);
  await ok();
  await ok();
  assert.equal(loads, 1);

  const errors: unknown[] = [];
  const broken = cachedBanner(async () => {
    throw new Error('image illisible');
  }, error => errors.push(error));
  assert.equal(await broken(), null);
  assert.equal(await broken(), null);
  assert.equal(errors.length, 1);
});
