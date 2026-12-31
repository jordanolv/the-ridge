import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShopItemInfo } from '../../../../src/features/activity/activity.types';
import { buildCardThemeGroup, partitionCosmetics } from './card-theme-shop.ts';

function cosmetic(overrides: Partial<ShopItemInfo> & Pick<ShopItemInfo, 'id' | 'label' | 'price'>): ShopItemInfo {
  return {
    category: 'cosmetics',
    description: 'Description',
    durationDays: null,
    soon: false,
    packTier: null,
    packCards: null,
    ownedPacks: null,
    colorPicker: false,
    variants: [],
    activeRental: null,
    forever: null,
    ...overrides,
  };
}

const ROLE_COLOR = cosmetic({
  id: 'role-color',
  label: 'Rôle coloré',
  price: 40,
  durationDays: 30,
  colorPicker: true,
});

const EMPTY_RENTAL = cosmetic({
  id: 'profile-theme',
  label: 'Design de carte',
  price: 50,
  durationDays: 30,
  soon: true,
  variants: [],
});

const DESIGN_2026 = cosmetic({
  id: 'card-theme-2026',
  label: 'Design 2026',
  description: 'Un autre design pour les images de tes commandes (/me, /rl), à toi pour toujours : équipe-le ou retire-le à volonté.',
  price: 750,
  forever: { themeId: '2026', owned: false },
});

test('config serveur actuelle : une seule carte « Design de carte » avec Design 2026 à 750 RC à vie, sans doublon Bientôt disponible', () => {
  const entries = partitionCosmetics([ROLE_COLOR, EMPTY_RENTAL, DESIGN_2026]);

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'item');
  assert.equal(entries[0].item.id, 'role-color');

  assert.equal(entries[1].kind, 'card-themes');
  const { group } = entries[1];
  assert.equal(group.title, 'Design de carte');
  assert.equal(group.fallbackItem, null);
  assert.equal(group.offers.length, 1);

  const offer = group.offers[0];
  assert.equal(offer.kind, 'forever');
  assert.equal(offer.themeId, '2026');
  assert.equal(offer.label, 'Design 2026');
  assert.equal(offer.shortLabel, '2026');
  assert.equal(offer.price, 750);
  assert.equal(offer.owned, false);
  assert.equal(offer.item.id, 'card-theme-2026');
});

test('le prix permanent provient directement de la config serveur reçue', () => {
  const repriced = { ...DESIGN_2026, price: 900, forever: { themeId: '2026', owned: true } };
  const group = buildCardThemeGroup([EMPTY_RENTAL, repriced]);

  assert.ok(group);
  assert.equal(group.offers.length, 1);
  assert.equal(group.offers[0].kind, 'forever');
  assert.equal(group.offers[0].price, 900);
  assert.equal(group.offers[0].owned, true);
});

test('locations et designs permanents coexistent dans la même carte unifiée', () => {
  const expiresAt = Date.UTC(2027, 0, 25);
  const rentalWithVariant = cosmetic({
    id: 'profile-theme',
    label: 'Design de carte',
    price: 50,
    durationDays: 30,
    soon: false,
    variants: [{ id: 'aurore', label: 'Aurore boréale', color: '#1abc9c' }],
    activeRental: { variantId: 'aurore', variantLabel: 'Aurore boréale', expiresAt },
  });

  const entries = partitionCosmetics([ROLE_COLOR, rentalWithVariant, DESIGN_2026]);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].kind, 'card-themes');

  const { offers, fallbackItem } = entries[1].group;
  assert.equal(fallbackItem, null);
  assert.deepEqual(
    offers.map(o => ({ key: o.key, kind: o.kind, price: o.price })),
    [
      { key: 'forever:2026', kind: 'forever', price: 750 },
      { key: 'rental:aurore', kind: 'rental', price: 50 },
    ],
  );
  assert.equal(offers[1].kind, 'rental');
  assert.equal(offers[1].activeExpiresAt, expiresAt);
  assert.equal(offers[1].durationDays, 30);
});

test('sans aucun design permanent ni location configurée, la carte retombe proprement sur Bientôt disponible', () => {
  const entries = partitionCosmetics([ROLE_COLOR, EMPTY_RENTAL]);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].kind, 'card-themes');
  assert.equal(entries[1].group.offers.length, 0);
  assert.equal(entries[1].group.fallbackItem?.id, 'profile-theme');
});

test('sans aucun article design de carte, partitionCosmetics conserve les autres cosmétiques intacts', () => {
  const entries = partitionCosmetics([ROLE_COLOR]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'item');
  assert.equal(entries[0].item.id, 'role-color');
});
