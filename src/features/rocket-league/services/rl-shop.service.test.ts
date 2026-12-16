import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeShopItem } from '../rocket-league.types';
import { rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const ROTATION = 1_797_451_200;

function item(id: number, productId: number, price: number, attributes: { Key: string; Value: string }[] = []): PrimeShopItem {
  return {
    ShopItemID: id,
    Title: null,
    StartDate: NOW - 3600,
    EndDate: ROTATION,
    Costs: [{ Price: [{ ID: 13, Amount: price }], Discount: null }],
    DeliverableProducts: [{ Count: 1, Product: { ProductID: productId, Attributes: attributes } }],
  };
}

function shopHarness(settings = { shopEnabled: true, shopChannelId: 'shop-channel' }) {
  const h = rlHarness({ nowS: NOW, settings });
  h.prime.shops = [
    { ID: 52, Name: 'Featured Shop', Type: 'Featured', StartDate: 1, EndDate: null },
    { ID: 425, Name: 'SPONGEBOB', Type: 'Bundle', StartDate: 1, EndDate: null },
  ];
  h.prime.catalogues = [{
    ShopID: 52,
    ShopItems: [
      item(1, 4770, 1100, [{ Key: 'Painted', Value: '14' }]),
      item(2, 13276, 700),
      { ...item(3, 23, 500), EndDate: NOW - 1 },
    ],
  }];
  h.prime.products = [
    { ID: 4770, Label: 'Dominus', LongLabel: 'Dominus', SlotLabel: 'Body', QualityLabel: 'Exotic' },
    { ID: 13276, Label: '', LongLabel: '', SlotLabel: 'Decal', QualityLabel: 'Exotic' },
  ];
  h.prime.paints = [{ ID: 14, Label: 'Titanium White' }];
  return h;
}

test('la boutique du jour publie les objets en vitrine encore en vente, avec nom, peinture et prix', async () => {
  const h = shopHarness();
  assert.equal(await h.services.shop.publishIfChanged(), 'published');

  const [post] = h.discord.shops;
  assert.equal(post.channelId, 'shop-channel');
  assert.equal(post.endsAt, ROTATION);
  assert.deepEqual(post.sections, [{
    shopName: 'Featured Shop',
    lines: [
      { name: 'Dominus', detail: 'Body · Exotic · Titanium White', price: 1100, currencyId: 13 },
      { name: 'Decal #13276', detail: 'Decal · Exotic', price: 700, currencyId: 13 },
    ],
  }]);
  assert.ok(h.prime.calls.includes('GetShopCatalogue:52'));
});

test('la même rotation n est publiée qu une fois', async () => {
  const h = shopHarness();
  await h.services.shop.publishIfChanged();
  assert.equal(await h.services.shop.publishIfChanged(), 'unchanged');
  assert.equal(h.discord.shops.length, 1);
});

test('boutique désactivée par défaut, publication forcée possible depuis le dashboard', async () => {
  const h = shopHarness({ shopEnabled: false, shopChannelId: 'shop-channel' });
  assert.equal(await h.services.shop.publishIfChanged(), 'disabled');
  assert.deepEqual(h.prime.calls, []);
  assert.equal(await h.services.shop.publishIfChanged({ force: true }), 'published');
});

test('une panne Prime pendant la boutique est journalisée sans faire tomber le bot', async () => {
  const h = shopHarness();
  h.prime.getStandardShops = async () => { throw new Error('fetch failed'); };
  assert.equal(await h.services.shop.publishIfChanged(), 'failed');
  assert.equal(h.logs[0].level, 'error');
  assert.equal(h.discord.shops.length, 0);
});
