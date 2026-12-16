import { PrimePaint, PrimeProduct, PrimeShop, PrimeShopCatalogue, PrimeShopItem, ShopLine, ShopSection } from '../rocket-league.types';
import { SHOP_TYPES } from '../rocket-league.constants';

const MAIN_SHOP_NAME = 'featured shop';
export const DAILY_SECTION_TITLE = 'Boutique du jour';
const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'VeryRare', 'Import', 'Exotic', 'BlackMarket', 'Limited', 'Premium', 'Legacy'];

const activeAt = (item: { StartDate: number | null; EndDate: number | null }, nowS: number) =>
  (item.StartDate ?? 0) <= nowS && (!item.EndDate || item.EndDate > nowS);

const isMainShop = (shop: PrimeShop) => (shop.Name ?? '').toLowerCase() === MAIN_SHOP_NAME;

export function displayedShops(shops: PrimeShop[], nowS: number): PrimeShop[] {
  const order = (shop: PrimeShop) => (isMainShop(shop) ? -1 : SHOP_TYPES.indexOf(shop.Type ?? ''));
  return shops
    .filter((shop) => SHOP_TYPES.includes(shop.Type ?? '') && activeAt(shop, nowS))
    .sort((a, b) => order(a) - order(b));
}

export interface ActiveShop {
  shop: PrimeShop;
  items: PrimeShopItem[];
}

export function activeItems(shops: PrimeShop[], catalogues: PrimeShopCatalogue[], nowS: number): ActiveShop[] {
  return shops
    .map((shop) => ({
      shop,
      items: (catalogues.find((catalogue) => catalogue.ShopID === shop.ID)?.ShopItems ?? [])
        .filter((item) => activeAt(item, nowS)),
    }))
    .filter((entry) => entry.items.length > 0);
}

export function productIdsOf(active: ActiveShop[]): number[] {
  const ids = active.flatMap((entry) => entry.items.flatMap((item) =>
    (item.DeliverableProducts ?? []).map((deliverable) => deliverable.Product.ProductID)));
  return [...new Set(ids)];
}

export function rotationEnd(active: ActiveShop[]): number | null {
  const ends = active.flatMap((entry) => entry.items.map((item) => item.EndDate ?? 0)).filter((end) => end > 0);
  return ends.length ? Math.min(...ends) : null;
}

export function mainRotationEnd(active: ActiveShop[]): number | null {
  return rotationEnd(active.filter((entry) => isMainShop(entry.shop)));
}

export function chunk<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size));
  return chunks;
}

export const rarityRank = (rarity: string | null) => (rarity ? RARITY_ORDER.indexOf(rarity) : -1);

export function topLine(lines: ShopLine[]): ShopLine | null {
  return lines.reduce<ShopLine | null>((best, line) => (!best || rarityRank(line.rarity) > rarityRank(best.rarity) ? line : best), null);
}

function itemPrice(item: PrimeShopItem): Pick<ShopLine, 'price' | 'currencyId'> {
  const cost = item.Costs?.[0];
  const price = cost?.Discount?.Price?.[0] ?? cost?.Price?.[0];
  return { price: price?.Amount ?? null, currencyId: price?.ID ?? null };
}

function itemLine(item: PrimeShopItem, products: Map<number, PrimeProduct>, paints: Map<number, PrimePaint>, featured: boolean): ShopLine {
  const deliverables = item.DeliverableProducts ?? [];
  const first = deliverables[0]?.Product;
  const product = first ? products.get(first.ProductID) : undefined;
  const attribute = (key: string) => first?.Attributes?.find((entry) => entry.Key === key)?.Value;
  const paintId = Number(attribute('Painted')) || null;
  const paint = paintId ? paints.get(paintId) : undefined;
  return {
    name: item.Title || product?.LongLabel || product?.Label || null,
    productId: first?.ProductID ?? null,
    slot: product?.SlotLabel || null,
    description: item.Description || null,
    rarity: attribute('Quality') || product?.QualityLabel || null,
    paint: paint?.Label ?? null,
    paintHex: paint?.Hex ?? null,
    paintId,
    extraItems: Math.max(0, deliverables.length - 1),
    ...itemPrice(item),
    imageUrl: item.ImageURL || null,
    endDate: item.EndDate ?? null,
    featured,
  };
}

export function shopSections(active: ActiveShop[], products: PrimeProduct[], paints: PrimePaint[]): ShopSection[] {
  const productsById = new Map(products.map((product) => [product.ID, product]));
  const paintsById = new Map(paints.map((paint) => [paint.ID, paint]));
  const rotation = mainRotationEnd(active);
  const lastsLonger = (item: PrimeShopItem) => rotation !== null && (item.EndDate ?? 0) > rotation;

  return active.map((entry) => {
    if (!isMainShop(entry.shop)) {
      return { title: entry.shop.Name || 'Vitrine', lines: entry.items.map((item) => itemLine(item, productsById, paintsById, false)) };
    }
    const featured = entry.items.filter(lastsLonger);
    const daily = entry.items.filter((item) => !lastsLonger(item));
    return {
      title: DAILY_SECTION_TITLE,
      lines: [...featured.map((item) => itemLine(item, productsById, paintsById, true)),
        ...daily.map((item) => itemLine(item, productsById, paintsById, false))],
    };
  });
}

const parisClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function parisMinuteOfDay(date: Date): number {
  const [hour, minute] = parisClock.format(date).split(':').map(Number);
  return hour * 60 + minute;
}

export function parseShopTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
