import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bannerFileName, cachedBanner, loadRefugeBanner, REFUGE_BANNER_SVG } from './refuge-banner';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('le dessin vectoriel du dépôt devient une bannière PNG compacte et large', async () => {
  const banner = await loadRefugeBanner();
  assert.ok(banner.data.subarray(0, 4).equals(PNG_MAGIC));
  assert.equal(banner.data.readUInt32BE(16), 1200);
  assert.equal(banner.data.readUInt32BE(20), 360);
  assert.ok(banner.data.length < 400_000, `${banner.data.length} octets`);
  assert.equal(banner.name, bannerFileName(await readFile(REFUGE_BANNER_SVG)));
  assert.match(banner.name, /^refuge-chalet-[0-9a-f]{10}\.png$/);
});

test('le nom suit le dessin : retoucher le SVG change la pièce jointe', () => {
  assert.notEqual(bannerFileName(Buffer.from('<svg a/>')), bannerFileName(Buffer.from('<svg b/>')));
  assert.equal(bannerFileName(Buffer.from('<svg a/>')), bannerFileName(Buffer.from('<svg a/>')));
});

test('rendu une seule fois ; un échec est signalé une fois et le panneau continue sans bannière', async () => {
  let loads = 0;
  const ok = cachedBanner(async () => (loads++, { name: 'b.png', data: Buffer.from('x') }), assert.fail);
  await ok();
  await ok();
  assert.equal(loads, 1);

  const errors: unknown[] = [];
  const broken = cachedBanner(async () => {
    throw new Error('svg illisible');
  }, error => errors.push(error));
  assert.equal(await broken(), null);
  assert.equal(await broken(), null);
  assert.equal(errors.length, 1);
});
