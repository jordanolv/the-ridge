import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle } from 'discord.js';
import { PrimeShopItem, RlSettings, ShopLine, ShopSnapshot } from '../rocket-league.types';
import { FakeSnapshots, rlHarness } from '../testing/rl-fakes';
import { expirationFields, parseShopButtonId, priceRange, shopButtonId, shopField, shopMessage } from './rl-shop.views';
import { displayName, durationLabel, formatShopDay, unknownNameNote } from './shop.labels';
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

function shopHarness(settings: Partial<RlSettings> = { shopEnabled: true, shopChannelId: 'shop-channel' }, nowS = WINTER_21H, snapshots?: FakeSnapshots) {
  const h = rlHarness({ nowS, settings, snapshots });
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

const LINE: ShopLine = {
  name: 'Objet', productId: 1, slot: 'Body', description: null, rarity: 'Rare', paint: null, paintHex: null, paintId: null,
  extraItems: 0, price: 100, currencyId: 13, imageUrl: null, endDate: null, featured: false,
};

function snapshotOf(sections: ShopSnapshot['sections']): ShopSnapshot {
  return { id: 'a'.repeat(24), day: '2026-12-16', takenAt: WINTER_21H, endsAt: ROTATION, sections };
}

test('à 21 h, la boutique part une seule fois : la boutique du jour d abord, puis une section par vitrine', async () => {
  const h = shopHarness({ shopEnabled: true, shopChannelId: 'shop-channel' }, WINTER_21H - 60);
  assert.equal(await h.services.shop.tick(), 'not-due');

  h.clock.nowS = WINTER_21H;
  assert.equal(await h.services.shop.tick(), 'published');
  assert.equal(await h.services.shop.tick(), 'already-posted');
  h.clock.nowS += 2 * 3600;
  assert.equal(await h.services.shop.tick(), 'already-posted');
  assert.equal(h.discord.shops.length, 1);

  const { channelId, view } = h.discord.shops[0];
  assert.equal(channelId, 'shop-channel');
  assert.equal(view.sectionIndex, 0);
  assert.deepEqual(view.images, [Buffer.from(`png-${view.snapshot.id}-0`)]);
  assert.equal(view.snapshot.day, '2026-12-16');
  assert.equal(view.snapshot.endsAt, ROTATION);
  assert.deepEqual(h.snapshots.docs.map((doc) => doc.id), [view.snapshot.id]);
  assert.deepEqual(view.snapshot.sections.map((section) => [section.title, section.lines.map((line) => [line.name, line.featured])]), [
    ['Boutique du jour', [[null, true], ['Dominus', false], ['OEM', false]]],
    ['SUPERSONIC CUSTOMS', [['Octane', false]]],
  ]);
  const [, dominus, oem] = view.snapshot.sections[0].lines;
  assert.deepEqual([dominus.slot, dominus.rarity, dominus.paint, dominus.price, dominus.currencyId], ['Body', 'Exotic', 'Titanium White', 1100, 13]);
  assert.equal(oem.rarity, 'VeryRare');
  assert.ok(!h.prime.calls.some((call) => call.startsWith('GetProductThumbnail')));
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
  assert.deepEqual(h.discord.shops.map((shop) => shop.view.snapshot.day), ['2026-12-16', '2026-12-17']);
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

const THUMBNAIL = 'https://cdn.discordapp.com/avatars/1/bot.png';
const SHOP_COLOR = 0x55ccfc;
const FOOTER = 'The Ridge · Boutique Rocket League';
const credits = (amount: number) => amount.toLocaleString('fr-FR');

function buttonsOf(message: ReturnType<typeof shopMessage>) {
  return message.components.flatMap((row) => row.components.map((button) => button.toJSON()))
    .map((button) => ({
      label: 'label' in button ? button.label : null,
      style: button.style,
      disabled: button.disabled ?? false,
      target: 'custom_id' in button ? parseShopButtonId(button.custom_id) : null,
    }));
}

test('la boutique part en un embed : titre daté, fourchette de prix, expirations, image, avatar du bot et heure', async () => {
  const h = shopHarness();
  await h.services.shop.tick();
  const { view } = h.discord.shops[0];
  const message = shopMessage(view, THUMBNAIL);

  assert.equal(message.embeds.length, 1);
  const embed = message.embeds[0].toJSON();
  assert.equal(embed.title, 'Boutique du jour (2026-12-16)');
  assert.equal(embed.color, SHOP_COLOR);
  assert.deepEqual(embed.fields, [
    { name: 'Fourchette de prix', value: `300 - ${credits(1100)} crédits`, inline: true },
    { name: 'Expiration des objets à la une', value: `<t:${ROTATION + 86400}:f>`, inline: true },
    { name: 'Expiration des objets du jour', value: `<t:${ROTATION}:f>`, inline: true },
  ]);
  assert.equal(embed.image?.url, 'attachment://boutique-rl-1-1.png');
  assert.equal(embed.thumbnail?.url, THUMBNAIL);
  assert.equal(embed.footer?.text, FOOTER);
  assert.equal(embed.timestamp, new Date(WINTER_21H * 1000).toISOString());
  assert.deepEqual(message.files.map((file) => file.name), ['boutique-rl-1-1.png']);
  assert.ok(!JSON.stringify(embed).toLowerCase().includes('garage'));
});

test('un bouton par boutique sous l embed, celle affichée désactivée', async () => {
  const h = shopHarness();
  await h.services.shop.tick();
  const { view } = h.discord.shops[0];

  assert.deepEqual(buttonsOf(shopMessage(view, THUMBNAIL)), [
    { label: 'Boutique du jour', style: ButtonStyle.Primary, disabled: true, target: { snapshotId: view.snapshot.id, sectionIndex: 0 } },
    { label: 'SUPERSONIC CUSTOMS', style: ButtonStyle.Secondary, disabled: false, target: { snapshotId: view.snapshot.id, sectionIndex: 1 } },
  ]);
});

test('changer de vitrine change le titre, la fourchette, les expirations, l image et le bouton actif', async () => {
  const h = shopHarness();
  await h.services.shop.tick();
  const view = await h.services.shop.view(h.discord.shops[0].view.snapshot.id, 1);
  const message = shopMessage(view!, THUMBNAIL);
  const embed = message.embeds[0].toJSON();

  assert.equal(embed.title, 'SUPERSONIC CUSTOMS (2026-12-16)');
  assert.deepEqual(embed.fields, [
    { name: 'Fourchette de prix', value: '700 crédits', inline: true },
    { name: 'Expiration de la vitrine', value: `<t:${ROTATION}:f>`, inline: true },
  ]);
  assert.equal(embed.image?.url, 'attachment://boutique-rl-2-1.png');
  assert.deepEqual(message.files.map((file) => file.name), ['boutique-rl-2-1.png']);
  assert.deepEqual(buttonsOf(message).map((button) => button.disabled), [false, true]);
});

test('une vitrine en plusieurs images : une image par embed, pied de page sous la dernière', () => {
  const view = { snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [LINE] }]), sectionIndex: 0, images: [Buffer.from('a'), Buffer.from('b'), Buffer.from('c')] };
  const embeds = shopMessage(view, THUMBNAIL).embeds.map((embed) => embed.toJSON());

  assert.deepEqual(embeds.map((embed) => embed.image?.url), [1, 2, 3].map((page) => `attachment://boutique-rl-1-${page}.png`));
  assert.ok(embeds.every((embed) => embed.color === SHOP_COLOR));
  assert.deepEqual(embeds.map((embed) => embed.footer?.text ?? null), [null, null, FOOTER]);
});

test('fourchette de prix : prix unique, prix inconnus et autres devises ignorés', () => {
  assert.equal(priceRange([LINE]), '100 crédits');
  assert.equal(priceRange([{ ...LINE, price: 2000 }, { ...LINE, price: 300 }, { ...LINE, price: null }]), `300 - ${credits(2000)} crédits`);
  assert.equal(priceRange([{ ...LINE, price: 50, currencyId: 99 }, { ...LINE, price: 500 }]), '500 crédits');
  assert.equal(priceRange([{ ...LINE, price: null }]), null);

  const unpriced = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [{ ...LINE, price: null }] }]), sectionIndex: 0, images: null }, null);
  assert.ok(!unpriced.embeds[0].data.fields?.some((field) => field.name === 'Fourchette de prix'));
});

test('expirations : seulement les groupes présents, l objet qui part le plus tôt fait foi', () => {
  const daily = { title: 'Boutique du jour', lines: [{ ...LINE, endDate: ROTATION + 60 }, { ...LINE, endDate: ROTATION }] };
  assert.deepEqual(expirationFields(daily), [{ name: 'Expiration des objets du jour', value: `<t:${ROTATION}:f>`, inline: true }]);
  const featuredOnly = { title: 'Boutique du jour', lines: [{ ...LINE, featured: true, endDate: ROTATION }] };
  assert.deepEqual(expirationFields(featuredOnly).map((field) => field.name), ['Expiration des objets à la une']);
  assert.deepEqual(expirationFields({ title: 'Vitrine', lines: [LINE] }), []);
});

test('si l image ne se rend pas, la boutique part quand même : même embed d en-tête, objets en champs', async () => {
  const h = shopHarness();
  h.renderer.fail = true;
  assert.equal(await h.services.shop.tick(), 'published');

  const { view } = h.discord.shops[0];
  assert.equal(view.images, null);
  assert.equal(h.logs[0].level, 'warning');
  const message = shopMessage(view, THUMBNAIL);
  assert.deepEqual(message.files.map((file) => file.name), []);
  const [header, items, extra] = message.embeds.map((embed) => embed.toJSON());
  assert.equal(header.title, 'Boutique du jour (2026-12-16)');
  assert.equal(header.image, undefined);
  assert.equal(header.thumbnail?.url, THUMBNAIL);
  assert.deepEqual(header.fields?.map((field) => field.name), ['Fourchette de prix', 'Expiration des objets à la une', 'Expiration des objets du jour']);
  assert.equal(extra, undefined);
  assert.equal(items.color, SHOP_COLOR);
  assert.equal(items.fields?.[0].name, '⭐ Nouveauté');
  assert.deepEqual(items.fields?.[1], {
    name: '🟡 Dominus',
    value: `Carrosserie · Exotique · 🎨 Titanium White\n💰 **${credits(1100)}** crédits`,
    inline: true,
  });
  assert.equal(items.footer?.text, FOOTER);
  assert.equal(items.timestamp, new Date(WINTER_21H * 1000).toISOString());
  assert.equal(buttonsOf(message).length, 2);
});

test('sans avatar du bot, l embed part sans vignette ni pièce jointe en trop', () => {
  const message = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [LINE] }]), sectionIndex: 0, images: [Buffer.from('png')] }, null);
  assert.equal(message.embeds[0].data.thumbnail, undefined);
  assert.deepEqual(message.files.map((file) => file.name), ['boutique-rl-1-1.png']);
});

test('un bouton affiche une autre boutique, même après un redémarrage du bot', async () => {
  const snapshots = new FakeSnapshots();
  const before = shopHarness(undefined, WINTER_21H, snapshots);
  await before.services.shop.tick();
  const { snapshot } = before.discord.shops[0].view;

  const after = shopHarness(undefined, WINTER_21H + 3600, snapshots);
  const view = await after.services.shop.view(snapshot.id, 1);
  assert.equal(view?.sectionIndex, 1);
  assert.deepEqual(view?.images, [Buffer.from(`png-${snapshot.id}-1`)]);
  assert.deepEqual(after.prime.calls, []);
  assert.equal(after.discord.shops.length, 0);

  await after.services.shop.view(snapshot.id, 1);
  assert.equal(after.renderer.renders.length, 1);

  assert.equal(await after.services.shop.view(snapshot.id, 7), null);
  assert.equal(await after.services.shop.view('f'.repeat(24), 0), null);
  after.renderer.fail = true;
  assert.equal((await after.services.shop.view(snapshot.id, 0))?.images, null);
});

test('les identifiants de bouton se relisent et refusent le reste', () => {
  const id = shopButtonId('0123456789abcdef01234567', 3);
  assert.equal(id, 'rl:shop:0123456789abcdef01234567:3');
  assert.deepEqual(parseShopButtonId(id), { snapshotId: '0123456789abcdef01234567', sectionIndex: 3 });
  assert.equal(parseShopButtonId('rl:shop:pas-un-id:3'), null);
  assert.equal(parseShopButtonId('rl:tournament:join:1'), null);
});

test('une seule boutique : pas de boutons ; au-delà de 25, les suivantes ne sont pas proposées', () => {
  const one = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [LINE] }]), sectionIndex: 0, images: null }, THUMBNAIL);
  assert.equal(one.components.length, 0);
  const many = shopMessage({
    snapshot: snapshotOf(Array.from({ length: 30 }, (_, i) => ({ title: `Vitrine ${i}`, lines: [LINE] }))),
    sectionIndex: 0, images: [Buffer.from('png')],
  }, THUMBNAIL);
  assert.equal(many.components.length, 5);
  assert.ok(many.components.every((row) => row.components.length <= 5));
});

test('le repli texte tient dans un seul message, même avec beaucoup d objets', () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ ...LINE, name: `${'x'.repeat(200)}${i}` }));
  const message = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines }]), sectionIndex: 0, images: null }, THUMBNAIL);
  assert.ok(message.embeds.length <= 10);
  const chars = message.embeds.reduce((sum, embed) => sum + (embed.data.title?.length ?? 0) + (embed.data.description?.length ?? 0)
    + (embed.data.footer?.text.length ?? 0) + (embed.data.fields ?? []).reduce((n, field) => n + field.name.length + field.value.length, 0), 0);
  assert.ok(chars <= 6000, `${chars} caractères`);
  assert.ok(message.embeds.every((embed) => (embed.data.fields?.length ?? 0) <= 25));
  assert.match(message.embeds.at(-1)!.data.footer!.text, /^… et \d+ autre\(s\) objet\(s\) · The Ridge · Boutique Rocket League$/);
});

test('libellés : objet sans nom, prix, durée', () => {
  assert.equal(displayName({ ...LINE, name: null }), 'Nouveauté');
  assert.equal(unknownNameNote({ ...LINE, name: null, productId: 13276 }), 'Nom pas encore connu · #13276');
  assert.equal(unknownNameNote(LINE), null);
  assert.equal(shopField({ ...LINE, price: null }).value, 'Carrosserie · Rare\n💰 Prix inconnu');
  assert.equal(shopField({ ...LINE, price: 0 }).value, 'Carrosserie · Rare\n💰 Gratuit');
  assert.equal(durationLabel(WINTER_21H + 5 * 3600, WINTER_21H), '5 H');
  assert.equal(durationLabel(WINTER_21H + 24 * 3600, WINTER_21H), '1 JOUR');
  assert.equal(durationLabel(WINTER_21H + 72 * 3600, WINTER_21H), '3 JOURS');
  assert.equal(durationLabel(WINTER_21H - 1, WINTER_21H), null);
  assert.equal(formatShopDay('2026-07-01'), 'Mercredi 1 juillet 2026');
});
