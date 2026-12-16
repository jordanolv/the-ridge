import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle } from 'discord.js';
import { PrimeShopItem, RlSettings, ShopLine, ShopSnapshot } from '../rocket-league.types';
import { FakeSnapshots, rlHarness } from '../testing/rl-fakes';
import { parseShopButtonId, shopButtonId, shopField, shopMessage } from './rl-shop.views';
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

test('si l image ne se rend pas, la boutique part quand même en embeds', async () => {
  const h = shopHarness();
  h.renderer.fail = true;
  assert.equal(await h.services.shop.tick(), 'published');

  const { view } = h.discord.shops[0];
  assert.equal(view.images, null);
  assert.equal(h.logs[0].level, 'warning');
  const message = shopMessage(view);
  assert.equal(message.files.length, 0);
  const [header, items] = message.embeds.map((embed) => embed.data);
  assert.equal(header.title, '🛒 Boutique du jour');
  assert.match(header.description!, /Mercredi 16 décembre 2026/);
  assert.equal(items, undefined);
  assert.deepEqual(header.fields?.[1], {
    name: '🟡 Dominus',
    value: `Carrosserie · Exotique · 🎨 Titanium White\n💰 **${(1100).toLocaleString('fr-FR')}** crédits`,
    inline: true,
  });
  assert.equal(header.fields?.[0].name, '⭐ Nouveauté');
  assert.equal(header.footer?.text, 'Prochaine rotation');
  assert.equal(header.timestamp, new Date(ROTATION * 1000).toISOString());
});

test('le message porte l image en pièce jointe et un bouton par boutique', async () => {
  const h = shopHarness();
  await h.services.shop.tick();
  const { view } = h.discord.shops[0];
  const message = shopMessage(view);

  assert.equal(message.embeds.length, 0);
  assert.equal(message.files.length, 1);
  assert.match(message.content, /Boutique du jour — prochaine rotation <t:\d+:R>/);
  const buttons = message.components.flatMap((row) => row.components.map((button) => button.toJSON()));
  assert.deepEqual(buttons.map((button) => ['label' in button && button.label, 'style' in button && button.style]), [
    ['Boutique du jour', ButtonStyle.Primary],
    ['SUPERSONIC CUSTOMS', ButtonStyle.Secondary],
  ]);
  assert.deepEqual(buttons.map((button) => 'custom_id' in button && parseShopButtonId(button.custom_id)), [
    { snapshotId: view.snapshot.id, sectionIndex: 0 },
    { snapshotId: view.snapshot.id, sectionIndex: 1 },
  ]);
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
  const one = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [LINE] }]), sectionIndex: 0, images: null, nowS: WINTER_21H });
  assert.equal(one.components.length, 0);
  const many = shopMessage({
    snapshot: snapshotOf(Array.from({ length: 30 }, (_, i) => ({ title: `Vitrine ${i}`, lines: [LINE] }))),
    sectionIndex: 0, images: [Buffer.from('png')], nowS: WINTER_21H,
  });
  assert.equal(many.components.length, 5);
  assert.ok(many.components.every((row) => row.components.length <= 5));
});

test('le repli texte tient dans un seul message, même avec beaucoup d objets', () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ ...LINE, name: `${'x'.repeat(200)}${i}` }));
  const message = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines }]), sectionIndex: 0, images: null, nowS: WINTER_21H });
  assert.ok(message.embeds.length <= 10);
  const chars = message.embeds.reduce((sum, embed) => sum + (embed.data.title?.length ?? 0) + (embed.data.description?.length ?? 0)
    + (embed.data.footer?.text.length ?? 0) + (embed.data.fields ?? []).reduce((n, field) => n + field.name.length + field.value.length, 0), 0);
  assert.ok(chars <= 6000, `${chars} caractères`);
  assert.match(message.embeds.at(-1)!.data.footer!.text, /^… et \d+ autre\(s\) objet\(s\) · Prochaine rotation$/);
});

test('une boutique terminée le dit au lieu d annoncer la rotation', () => {
  const message = shopMessage({ snapshot: snapshotOf([{ title: 'Boutique du jour', lines: [LINE] }]), sectionIndex: 0, images: null, nowS: ROTATION + 1 });
  assert.match(message.content, /boutique terminée <t:\d+:R>/);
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
