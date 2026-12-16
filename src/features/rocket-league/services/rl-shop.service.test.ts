import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeShopItem, RlSettings } from '../rocket-league.types';
import { rlHarness } from '../testing/rl-fakes';
import { shopMessages, shopField, formatShopDay } from './rl-shop.views';
import { parisMinuteOfDay, parseShopTime } from './shop.rules';

const WINTER_21H = Date.UTC(2026, 11, 16, 20, 0) / 1000;
const ROTATION = WINTER_21H + 23 * 3600;

function item(id: number, productId: number, price: number, attributes: { Key: string; Value: string }[] = [], endDate = ROTATION): PrimeShopItem {
  return {
    ShopItemID: id,
    Title: null,
    StartDate: WINTER_21H - 3600,
    EndDate: endDate,
    Costs: [{ Price: [{ ID: 13, Amount: price }], Discount: null }],
    DeliverableProducts: [{ Count: 1, Product: { ProductID: productId, Attributes: attributes } }],
  };
}

function shopHarness(settings: Partial<RlSettings> = { shopEnabled: true, shopChannelId: 'shop-channel' }, nowS = WINTER_21H) {
  const h = rlHarness({ nowS, settings });
  h.prime.shops = [
    { ID: 52, Name: 'Featured Shop', Type: 'Featured', StartDate: 1, EndDate: null },
    { ID: 474, Name: 'SUPERSONIC CUSTOMS', Type: 'Featured', StartDate: 1, EndDate: null },
    { ID: 425, Name: 'SPONGEBOB', Type: 'Bundle', StartDate: 1, EndDate: null },
  ];
  h.prime.catalogues = [
    {
      ShopID: 52,
      ShopItems: [
        item(1, 13276, 700, [], ROTATION + 86400),
        item(2, 4770, 1100, [{ Key: 'Painted', Value: '14' }]),
        item(3, 376, 300, [{ Key: 'Quality', Value: 'VeryRare' }]),
        { ...item(4, 23, 500), EndDate: WINTER_21H - 1 },
      ],
    },
    { ShopID: 474, ShopItems: [item(5, 23, 700)] },
  ];
  h.prime.products = [
    { ID: 4770, Label: 'Dominus', LongLabel: 'Dominus', SlotLabel: 'Body', QualityLabel: 'Exotic' },
    { ID: 13276, Label: '', LongLabel: '', SlotLabel: 'Decal', QualityLabel: 'Exotic' },
    { ID: 376, Label: 'OEM', LongLabel: 'OEM', SlotLabel: 'Wheels', QualityLabel: 'Common' },
    { ID: 23, Label: 'Octane', LongLabel: 'Octane', SlotLabel: 'Body', QualityLabel: 'Common' },
  ];
  h.prime.paints = [{ ID: 14, Label: 'Titanium White' }];
  return h;
}

test('l heure de Paris suit l heure d été', () => {
  assert.equal(parisMinuteOfDay(new Date(WINTER_21H * 1000)), 21 * 60);
  assert.equal(parisMinuteOfDay(new Date(Date.UTC(2026, 6, 16, 19, 0))), 21 * 60);
  assert.equal(parseShopTime('21:00'), 21 * 60);
  assert.equal(parseShopTime('7:5'), null);
  assert.equal(parseShopTime('24:00'), null);
});

test('à 21 h, la boutique part une seule fois, découpée en Featured, Daily et vitrines', async () => {
  const h = shopHarness({ shopEnabled: true, shopChannelId: 'shop-channel' }, WINTER_21H - 60);
  assert.equal(await h.services.shop.tick(), 'not-due');

  h.clock.nowS = WINTER_21H;
  assert.equal(await h.services.shop.tick(), 'published');
  assert.equal(await h.services.shop.tick(), 'already-posted');
  h.clock.nowS += 2 * 3600;
  assert.equal(await h.services.shop.tick(), 'already-posted');
  assert.equal(h.discord.shops.length, 1);

  const { channelId, post } = h.discord.shops[0];
  assert.equal(channelId, 'shop-channel');
  assert.equal(post.day, '2026-12-16');
  assert.equal(post.endsAt, ROTATION);
  assert.deepEqual(post.sections.map((section) => [section.title, section.lines.map((line) => line.name)]), [
    ['Featured', ['Decal #13276']],
    ['Daily', ['Dominus', 'OEM']],
    ['SUPERSONIC CUSTOMS', ['Octane']],
  ]);
  const [dominus, oem] = post.sections[1].lines;
  assert.deepEqual([dominus.slot, dominus.rarity, dominus.paint, dominus.price, dominus.currencyId], ['Body', 'Exotic', 'Titanium White', 1100, 13]);
  assert.equal(oem.rarity, 'VeryRare');
  assert.ok(h.prime.calls.includes('GetProductThumbnail:4770:14'));
  assert.equal(post.thumbnails.length, 3);
});

test('le lendemain, la boutique repart à l heure configurée', async () => {
  const h = shopHarness({ shopEnabled: true, shopChannelId: 'shop-channel', shopPostTime: '22:30' });
  assert.equal(await h.services.shop.tick(), 'not-due');
  h.clock.nowS = WINTER_21H + 90 * 60;
  assert.equal(await h.services.shop.tick(), 'published');
  h.clock.nowS += 24 * 3600;
  h.prime.catalogues[0].ShopItems!.forEach((entry) => { entry.EndDate = h.clock.nowS + 3600; });
  h.prime.catalogues[1].ShopItems![0].EndDate = h.clock.nowS + 3600;
  assert.equal(await h.services.shop.tick(), 'published');
  assert.deepEqual(h.discord.shops.map((shop) => shop.post.day), ['2026-12-16', '2026-12-17']);
});

test('désactivée par défaut, publication manuelle possible depuis le dashboard', async () => {
  const h = shopHarness({ shopEnabled: false, shopChannelId: 'shop-channel' });
  assert.equal(await h.services.shop.tick(), 'disabled');
  assert.deepEqual(h.prime.calls, []);
  assert.equal(await h.services.shop.publishNow(), 'published');
  assert.equal(await h.services.shop.tick(), 'disabled');
});

test('Prime en panne : rien n est posté, l erreur est journalisée et un nouvel essai a lieu 15 min plus tard', async () => {
  const h = shopHarness();
  const getStandardShops = h.prime.getStandardShops.bind(h.prime);
  h.prime.getStandardShops = async () => { throw new Error('fetch failed'); };
  assert.equal(await h.services.shop.tick(), 'failed');
  assert.equal(h.logs[0].level, 'error');
  h.clock.nowS += 60;
  assert.equal(await h.services.shop.tick(), 'already-posted');

  h.prime.getStandardShops = getStandardShops;
  h.clock.nowS = WINTER_21H + 15 * 60;
  assert.equal(await h.services.shop.tick(), 'published');
  assert.equal(h.discord.shops.length, 1);
});

test('l embed donne un champ par objet avec type, rareté et prix, en couleur de rareté', async () => {
  const h = shopHarness();
  await h.services.shop.tick();
  const [message, ...rest] = shopMessages(h.discord.shops[0].post);
  assert.equal(rest.length, 0);

  const [header, featured, daily, customs] = message.embeds.map((embed) => embed.data);
  assert.equal(header.title, '🛒 Boutique Rocket League');
  assert.match(header.description!, /Mercredi 16 décembre 2026/);
  assert.equal(daily.title, '🗓️ Daily');
  assert.equal(daily.color, 0xf0ca2a);
  assert.deepEqual(daily.fields?.[0], {
    name: '🟡 Dominus',
    value: `Carrosserie · Exotique · 🎨 Titanium White\n💰 **${(1100).toLocaleString('fr-FR')}** crédits`,
    inline: true,
  });
  assert.equal(featured.thumbnail?.url, 'attachment://rl-shop-0.jpg');
  assert.equal(customs.footer?.text, 'Prochaine rotation');
  assert.equal(customs.timestamp, new Date(ROTATION * 1000).toISOString());
  assert.equal(message.files.length, 3);
});

test('au-delà de 25 objets ou 10 embeds, la boutique se répartit sur plusieurs embeds et messages', () => {
  const line = { name: 'Objet', slot: 'Body', rarity: 'Rare', paint: null, extraItems: 0, price: 100, currencyId: 13, productId: 1, paintId: null };
  const sections = Array.from({ length: 12 }, (_, i) => ({ title: `Vitrine ${i}`, lines: Array.from({ length: i === 0 ? 30 : 1 }, () => line) }));
  const messages = shopMessages({ day: '2026-12-16', endsAt: null, sections, thumbnails: [] });
  assert.ok(messages.every((message) => message.embeds.length <= 10));
  assert.equal(messages.flatMap((message) => message.embeds).length, 1 + 13);
  const longNames = shopMessages({ day: '2026-12-16', endsAt: null, sections: [{ title: 'Daily', lines: Array.from({ length: 25 }, () => ({ ...line, name: 'x'.repeat(240) })) }], thumbnails: [] });
  for (const message of longNames) {
    const chars = message.embeds.reduce((sum, embed) => sum + (embed.data.title?.length ?? 0) + (embed.data.description?.length ?? 0)
      + (embed.data.fields ?? []).reduce((n, field) => n + field.name.length + field.value.length, 0), 0);
    assert.ok(chars <= 6000, `${chars} caractères`);
  }
  assert.equal(longNames.flatMap((message) => message.embeds.flatMap((embed) => embed.data.fields ?? [])).length, 25);
  assert.equal(shopField({ ...line, price: null }).value, 'Carrosserie · Rare\nPrix inconnu');
  assert.equal(formatShopDay('2026-07-01'), 'Mercredi 1 juillet 2026');
});
