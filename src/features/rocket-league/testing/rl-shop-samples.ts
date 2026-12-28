import { ShopLine, ShopSnapshot } from '../rocket-league.types';

export const SAMPLE_SHOP_NOW_S = Date.UTC(2026, 11, 16, 20, 0) / 1000;

const svg = (body: string, background = 'none') => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="${background}"/>${body}</svg>`,
);

const PICTURES = {
  wheel: svg('<circle cx="200" cy="150" r="110" fill="#1d1f24"/><circle cx="200" cy="150" r="70" fill="#c9ced6"/><circle cx="200" cy="150" r="22" fill="#4DB2F0"/>'),
  car: svg('<path d="M40 200 L90 130 L250 115 L340 160 L370 205 Z" fill="#e44b4b"/><circle cx="110" cy="210" r="30" fill="#1d1f24"/><circle cx="300" cy="210" r="30" fill="#1d1f24"/>'),
  decal: svg('<rect x="60" y="70" width="280" height="160" rx="20" fill="#f0ca2a"/><path d="M80 210 L170 100 L220 160 L250 125 L320 210 Z" fill="#0E0E10"/>', '#2a2d34'),
  boost: svg('<path d="M80 150 Q200 40 330 150 Q200 260 80 150 Z" fill="#e346c9"/><circle cx="330" cy="150" r="26" fill="#ffffff"/>'),
};

export const sampleShopLine = (i: number, overrides: Partial<ShopLine> = {}): ShopLine => ({
  name: `Objet ${i}`, productId: i, slot: 'Wheels', description: null, rarity: 'Exotic', paint: 'Titanium White', paintHex: 'FFFFFF',
  paintId: 1, extraItems: 0, price: 700, currencyId: 13, imageUrl: null, endDate: SAMPLE_SHOP_NOW_S + 5 * 3600, featured: false, ...overrides,
});

export const sampleShopSnapshot = (lines: ShopLine[], title = 'Boutique du jour'): ShopSnapshot => ({
  id: 'a'.repeat(24), day: '2026-12-16', takenAt: SAMPLE_SHOP_NOW_S, endsAt: SAMPLE_SHOP_NOW_S + 24 * 3600,
  sections: [{ title, lines }],
});

export interface ShopScenario {
  snapshot: ShopSnapshot;
  pictures: (Buffer | null)[];
}

export function standardShop(): ShopScenario {
  const lines = [
    sampleShopLine(1, { name: 'Fennec', slot: 'Body', rarity: 'Import', paint: 'Crimson', paintHex: 'D3202E', price: 1500, featured: true, endDate: SAMPLE_SHOP_NOW_S + 3 * 24 * 3600 }),
    sampleShopLine(2, { name: 'Draco', rarity: 'Exotic', price: 800 }),
    sampleShopLine(3, { name: 'Sticker Pic', slot: 'Decal', rarity: 'VeryRare', paint: null, price: 500 }),
    sampleShopLine(4, { name: 'Ion', slot: 'Rocket Boost', rarity: 'BlackMarket', paint: 'Sky Blue', paintHex: '4DB2F0', price: 2000 }),
    sampleShopLine(5, { name: 'Pack de démarrage', slot: null, description: 'BUNDLE', rarity: 'Premium', paint: null, extraItems: 4, price: 1000 }),
    sampleShopLine(6, { name: 'Zomba', rarity: 'Exotic', paint: null, price: 0 }),
  ];
  return { snapshot: sampleShopSnapshot(lines), pictures: [PICTURES.car, PICTURES.wheel, PICTURES.decal, PICTURES.boost, PICTURES.car, PICTURES.wheel] };
}

export function longShop(): ShopScenario {
  const lines = [
    sampleShopLine(1, { name: 'Octane: Spécial Édition Championnat du Monde 2026', slot: 'Body', rarity: 'Limited', paint: 'Forest Green Titanium White Edition', paintHex: '2E8B57', price: 1_234_567, featured: true, extraItems: 12, endDate: SAMPLE_SHOP_NOW_S + 40 * 60 }),
    sampleShopLine(2, { name: 'Roues absolument interminables du Refuge', rarity: 'Legacy', price: 99_999 }),
    sampleShopLine(3, { name: null, rarity: null, paint: null, price: null, productId: 987_654 }),
    sampleShopLine(4, { name: 'Explosion de but pyrotechnique géante', slot: 'Goal Explosion', rarity: 'BlackMarket', paint: null, currencyId: 99, price: 450 }),
  ];
  return { snapshot: sampleShopSnapshot(lines, 'Vitrine spéciale fêtes de fin d’année et tournoi du Refuge'), pictures: [PICTURES.car, null, null, PICTURES.boost] };
}

export function sparseShop(): ShopScenario {
  const lines = [sampleShopLine(1, { name: null, slot: null, description: null, rarity: null, paint: null, paintHex: null, price: null, endDate: null })];
  return { snapshot: { ...sampleShopSnapshot(lines, 'Boutique du jour'), endsAt: null }, pictures: [null] };
}
