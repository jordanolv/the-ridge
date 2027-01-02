import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardThemeAfterPurchase,
  clampQuantity,
  colorVariantId,
  COLOR_PRESETS,
  findCategory,
  findItem,
  itemsOf,
  findVariant,
  MAX_QUANTITY,
  PACK_WEEKLY_BUDGET,
  packTierOf,
  parseColorVariant,
  parseHex,
  PERMANENT_CARD_THEME_PRICES,
  permanentThemeItemId,
  quantityLabel,
  SHOP_CATEGORIES,
  SHOP_ITEMS,
} from './catalog';
import { ASTRONAUT_SKIN, skinOffer } from '../../shared/ascension/skins';

test('la quantité reste entre 1 et le plafond', () => {
  assert.equal(clampQuantity(0), 1);
  assert.equal(clampQuantity(-3), 1);
  assert.equal(clampQuantity(MAX_QUANTITY + 5), MAX_QUANTITY);
  assert.equal(clampQuantity(NaN), 1);
});

test('une location se compte en mois, un consommable en unités', () => {
  const rental = findItem('role-color')!;
  const consumable = findItem('pack-sentier')!;
  assert.equal(quantityLabel(rental, 1), '1 mois');
  assert.equal(quantityLabel(rental, 3), '3 mois');
  assert.equal(quantityLabel(consumable, 3), '×3');
});

test('tout article à variantes a une couleur et un emoji par variante', () => {
  for (const item of SHOP_ITEMS.filter(i => i.variants)) {
    for (const v of item.variants!) {
      assert.ok(v.emoji, `${item.id}/${v.id} sans emoji`);
      assert.ok(Number.isInteger(v.color), `${item.id}/${v.id} sans couleur`);
    }
  }
});

test('un article à variantes sans aucune variante est marqué bientôt', () => {
  for (const item of SHOP_ITEMS) {
    if (item.variants && item.variants.length === 0) {
      assert.equal(item.soon, true, `${item.id} vendable sans variante achetable`);
    }
  }
});

test('un code couleur se lit avec ou sans #, en court ou en long', () => {
  assert.equal(parseHex('#ff8800'), 0xff8800);
  assert.equal(parseHex('FF8800'), 0xff8800);
  assert.equal(parseHex(' #f80 '), 0xff8800);
  assert.equal(parseHex('#ff88'), undefined);
  assert.equal(parseHex('rouge'), undefined);
});

test('le noir pur reste une couleur', () => {
  assert.equal(parseHex('#000000'), 0x010101);
});

test('une couleur choisie fait l\'aller-retour par le customId', () => {
  const solid = parseColorVariant(colorVariantId(0xff8800))!;
  assert.equal(solid.color, 0xff8800);
  assert.equal(solid.secondaryColor, undefined);
  assert.equal(solid.label, '#FF8800');

  const gradient = parseColorVariant(colorVariantId(0xff8800, 0x3498db))!;
  assert.equal(gradient.secondaryColor, 0x3498db);
  assert.equal(gradient.label, '#FF8800 → #3498DB');

  assert.equal(parseColorVariant('nimporte'), undefined);
  assert.equal(parseColorVariant('ff8800-zz'), undefined);
});

test('une couleur toute prête garde son nom', () => {
  const preset = COLOR_PRESETS[0];
  assert.equal(parseColorVariant(colorVariantId(preset.color))!.label, preset.label);
});

test('le rôle coloré accepte n\'importe quelle couleur', () => {
  const item = findItem('role-color')!;
  assert.equal(findVariant(item, 'abcdef')!.color, 0xabcdef);
});

test('chaque catégorie a au moins un article', () => {
  for (const category of SHOP_CATEGORIES) assert.ok(itemsOf(category.id).length > 0, `${category.id} vide`);
});

test('une catégorie inconnue retombe sur la première', () => {
  assert.equal(findCategory('nimporte').id, SHOP_CATEGORIES[0].id);
  assert.equal(findCategory(undefined).id, SHOP_CATEGORIES[0].id);
  assert.equal(findCategory('cosmetics').id, 'cosmetics');
});

test('la limite hebdomadaire laisse acheter au moins un pack de chaque type', () => {
  const packs = SHOP_ITEMS.filter(item => packTierOf(item));
  assert.ok(packs.length > 0);
  for (const pack of packs) assert.ok(pack.price <= PACK_WEEKLY_BUDGET, pack.id);
});

test('le design 2026 se vend à vie, une seule fois, au prix réglé dans le catalogue', () => {
  const item = findItem(permanentThemeItemId('2026'))!;
  assert.equal(item.cardTheme, '2026');
  assert.equal(item.price, PERMANENT_CARD_THEME_PRICES['2026']);
  assert.equal(item.price, 750);
  assert.equal(item.durationDays, undefined, 'ni location ni expiration');
  assert.equal(item.variants, undefined);
});

test('la location de design garde 50 RC pour 30 jours et ne propose ni le 2026 ni le 2027', () => {
  const rental = findItem('profile-theme')!;
  assert.equal(rental.price, 50);
  assert.equal(rental.durationDays, 30);
  assert.equal(findVariant(rental, '2026'), undefined);
  assert.equal(findVariant(rental, 'classique'), undefined);
});

test('le design équipé survit à une location tant qu’il est loué ou acheté à vie', () => {
  assert.equal(cardThemeAfterPurchase(null, 'aurore'), null);
  assert.equal(cardThemeAfterPurchase('aurore', 'aurore'), 'aurore');
  assert.equal(cardThemeAfterPurchase('crepuscule', 'aurore'), null);
  assert.equal(cardThemeAfterPurchase('2026', 'aurore', ['2026']), '2026');
});

test('Iron Man à 750 RC et Astronaute à 500 RC, achetés une fois, masqués si aucun prix valide', () => {
  const skins = SHOP_ITEMS.filter(item => item.ascensionSkin);
  assert.deepEqual(skins.map(skin => [skin.id, skin.ascensionSkin, skin.price]), [
    ['ascension-skin', 'iron-man', 750],
    ['ascension-skin-astronaute', 'astronaute', 500],
  ]);
  for (const skin of skins) {
    assert.equal(skin.category, 'cosmetics');
    assert.equal(skin.durationDays, undefined);
    assert.equal(skin.variants, undefined);
    assert.equal(skin.soon, false);
    assert.doesNotMatch(skin.description, /à vie|permanent|toujours/i);
  }
  assert.equal(skinOffer({ ...ASTRONAUT_SKIN, price: null }).soon, true);
  assert.equal(skinOffer({ ...ASTRONAUT_SKIN, price: 0 }).soon, true);
});

test('un article acheté à vie ne précise pas de durée dans sa description', () => {
  for (const item of SHOP_ITEMS.filter(entry => entry.cardTheme || entry.ascensionSkin)) {
    assert.doesNotMatch(item.description, /à vie|permanent|toujours/i, item.id);
  }
});
