import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ShopLine, ShopSnapshot } from '../rocket-league.types';
import { TakumiShopRenderer } from './rl-shop.renderer';
import { ShopImages } from './rl-shop.images';
import { longShop, sparseShop, type ShopScenario } from '../testing/rl-shop-samples';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NOW_S = Date.UTC(2026, 11, 16, 20, 0) / 1000;
const picture = readFileSync(path.join(process.cwd(), 'assets', 'profile-card', 'level.png'));

const line = (i: number, overrides: Partial<ShopLine> = {}): ShopLine => ({
  name: `Objet ${i}`, productId: i, slot: 'Wheels', description: null, rarity: 'Exotic', paint: 'Titanium White', paintHex: 'FFFFFF',
  paintId: 1, extraItems: 0, price: 700, currencyId: 13, imageUrl: null, endDate: NOW_S + 5 * 3600, featured: false, ...overrides,
});

const snapshot = (lines: ShopLine[]): ShopSnapshot => ({
  id: 'a'.repeat(24), day: '2026-12-16', takenAt: NOW_S, endsAt: NOW_S + 24 * 3600,
  sections: [{ title: 'Boutique du jour', lines }],
});

const withPictures = { imagesFor: async (lines: ShopLine[]) => lines.map((_, i) => (i % 3 === 0 ? null : picture)) };

test('le rendu produit une image PNG, avec placeholder et objet sans nom', async () => {
  const lines = [
    line(1, { featured: true, endDate: NOW_S + 3 * 24 * 3600, extraItems: 4, imageUrl: 'https://example.test/art.png' }),
    line(2, { name: null, rarity: null, paint: null, price: 0 }),
    line(3, { price: null, slot: null, description: 'PLAYER BANNER' }),
  ];
  const [image, ...rest] = await new TakumiShopRenderer(withPictures).render(snapshot(lines), 0, NOW_S);
  assert.equal(rest.length, 0);
  assert.deepEqual(image.subarray(0, 8), PNG_SIGNATURE);
});

test('noms interminables, objet inconnu sans image ni prix et boutique sans fin connue se rendent', async () => {
  for (const { snapshot, pictures } of [longShop(), sparseShop()] as ShopScenario[]) {
    const [image] = await new TakumiShopRenderer({ imagesFor: async (lines) => lines.map((_, i) => pictures[i] ?? null) }).render(snapshot, 0, NOW_S);
    assert.deepEqual(image.subarray(0, 8), PNG_SIGNATURE);
  }
});

test('au-delà de 16 objets, la boutique se découpe en plusieurs images', async () => {
  const images = await new TakumiShopRenderer(withPictures).render(snapshot(Array.from({ length: 20 }, (_, i) => line(i))), 0, NOW_S);
  assert.equal(images.length, 2);
  assert.ok(images.every((image) => image.subarray(0, 8).equals(PNG_SIGNATURE)));
});

test('une section absente ou vide ne se rend pas', async () => {
  const renderer = new TakumiShopRenderer(withPictures);
  await assert.rejects(renderer.render(snapshot([]), 0, NOW_S));
  await assert.rejects(renderer.render(snapshot([line(1)]), 3, NOW_S));
});

test('les vignettes viennent de l image de l objet, sinon de Prime, et un échec donne un placeholder', async () => {
  const thumbnails: string[] = [];
  const prime = {
    getProductThumbnail: async (productId: number, paintId: number | null) => {
      thumbnails.push(`${productId}:${paintId}`);
      if (productId === 3) throw new Error('404');
      return picture;
    },
  };
  const fetched: string[] = [];
  const fetchImpl = async (url: string) => {
    fetched.push(url);
    return new Response(new Uint8Array(picture), { headers: { 'content-type': url.endsWith('.html') ? 'text/html' : 'image/png' } });
  };
  const images = new ShopImages(prime as never, fetchImpl);
  const result = await images.imagesFor([
    line(1, { imageUrl: 'https://cdn.test/art.png' }),
    line(2),
    line(3),
    line(4, { imageUrl: 'https://cdn.test/page.html' }),
    line(5, { productId: null }),
  ]);
  assert.deepEqual(result.map((image) => image !== null), [true, true, false, false, false]);
  assert.deepEqual(fetched, ['https://cdn.test/art.png', 'https://cdn.test/page.html']);
  assert.deepEqual(thumbnails, ['2:1', '3:1']);

  await images.imagesFor([line(1, { imageUrl: 'https://cdn.test/art.png' }), line(2)]);
  assert.equal(fetched.length, 2);
  assert.equal(thumbnails.length, 2);
});
