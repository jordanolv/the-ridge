import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { User } from 'discord.js';
import { findItem, SHOP_CATEGORIES } from '../catalog';
import { buildCatalogContainer, buildItemContainer } from './shop-ui.service';

const TCG_BOOSTERS_BUTTON = 'activity:open:tcg?section=boosters';
const user = { displayName: 'Alice', displayAvatarURL: () => 'https://cdn.example/alice.png' } as unknown as User;
const wallet = { balance: 500, packBudgetLeft: 200 };

function catalog(options: Parameters<typeof buildCatalogContainer>[4]) {
  const json = JSON.stringify(buildCatalogContainer(user, wallet, SHOP_CATEGORIES[0].id, 1, options).toJSON());
  return { json, customIds: [...json.matchAll(/"custom_id":"([^"]+)"/g)].map(match => match[1]) };
}

test('/shop avant la bascule : les packs Peak Hunters sont en vente, aucun renvoi vers le TCG', () => {
  const { json, customIds } = catalog({ packsRetired: false, canLaunchActivity: true });
  assert.ok(customIds.some(id => id.includes('pack-sentier')));
  assert.equal(customIds.includes(TCG_BOOSTERS_BUTTON), false);
  assert.equal(json.includes('Ridge TCG'), false);
});

test('/shop Peak Hunters retiré, TCG encore fermé : ni pack ni renvoi vers des boosters introuvables', () => {
  const { json, customIds } = catalog({ packsRetired: true, tcgOpen: false, canLaunchActivity: true });
  assert.equal(customIds.some(id => id.includes('pack-')), false);
  assert.equal(customIds.includes(TCG_BOOSTERS_BUTTON), false);
  assert.equal(json.includes('Ridge TCG'), false);
  assert.ok(customIds.length > 0, 'les cosmétiques restent en vente');
});

test('/shop TCG ouvert : plus de packs, un bouton ouvre les boosters du Ridge TCG dans l’Activity', () => {
  const { json, customIds } = catalog({ packsRetired: true, tcgOpen: true, canLaunchActivity: true });
  assert.equal(customIds.some(id => id.includes('pack-')), false);
  assert.ok(customIds.includes(TCG_BOOSTERS_BUTTON));
  assert.ok(json.includes('Ridge TCG'));
});

test('/shop TCG ouvert, dans un fil : le renvoi reste en texte, sans bouton Activity', () => {
  const { json, customIds } = catalog({ packsRetired: true, tcgOpen: true, canLaunchActivity: false });
  assert.equal(customIds.includes(TCG_BOOSTERS_BUTTON), false);
  assert.ok(json.includes('Ridge TCG'));
});

test('/shop propose les six skins et transmet la variante choisie à l’achat', () => {
  const item = findItem('ascension-skin')!;
  const catalog = JSON.stringify(buildCatalogContainer(user, wallet, 'cosmetics', 1).toJSON());
  assert.ok(catalog.includes(item.label));
  const detail = JSON.stringify(buildItemContainer(40, item, item.variants![0], 1).toJSON());
  for (const variant of item.variants!) assert.ok(detail.includes(variant.label));
  assert.ok(detail.includes('buy:ascension-skin:glacier:1'));
});
