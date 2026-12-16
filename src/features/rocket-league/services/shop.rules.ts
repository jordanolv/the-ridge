import { PrimePaint, PrimeProduct, PrimeShop, PrimeShopCatalogue, PrimeShopItem, ShopLine, ShopSection } from '../rocket-league.types';
import { FEATURED_SHOP_TYPE } from '../rocket-league.constants';

const MAIN_SHOP_NAME = 'featured shop';
const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'VeryRare', 'Import', 'Exotic', 'BlackMarket', 'Limited', 'Premium', 'Legacy'];

const activeAt = (item: { StartDate: number | null; EndDate: number | null }, nowS: number) =>
  (item.StartDate ?? 0) <= nowS && (!item.EndDate || item.EndDate > nowS);

export function featuredShops(shops: PrimeShop[], nowS: number): PrimeShop[] {
  return shops.filter((shop) => shop.Type === FEATURED_SHOP_TYPE && activeAt(shop, nowS));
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

function productName(product: PrimeProduct | undefined, productId: number): string {
  return product?.LongLabel || product?.Label || (product?.SlotLabel ? `${product.SlotLabel} #${productId}` : `Objet #${productId}`);
}

function itemLine(item: PrimeShopItem, products: Map<number, PrimeProduct>, paints: Map<number, string>): ShopLine {
  const deliverables = item.DeliverableProducts ?? [];
  const first = deliverables[0]?.Product;
  const product = first ? products.get(first.ProductID) : undefined;
  const attribute = (key: string) => first?.Attributes?.find((entry) => entry.Key === key)?.Value;
  const paintId = Number(attribute('Painted')) || null;
  return {
    name: item.Title || (first ? productName(product, first.ProductID) : `Offre #${item.ShopItemID}`),
    slot: product?.SlotLabel || null,
    rarity: attribute('Quality') || product?.QualityLabel || null,
    paint: paintId ? paints.get(paintId) ?? null : null,
    extraItems: Math.max(0, deliverables.length - 1),
    ...itemPrice(item),
    productId: first?.ProductID ?? null,
    paintId,
  };
}

export function shopSections(active: ActiveShop[], products: PrimeProduct[], paints: PrimePaint[]): ShopSection[] {
  const productsById = new Map(products.map((product) => [product.ID, product]));
  const paintsById = new Map(paints.map((paint) => [paint.ID, paint.Label]));
  const rotation = rotationEnd(active);
  const toLines = (items: PrimeShopItem[]) => items.map((item) => itemLine(item, productsById, paintsById));

  return active.flatMap((entry): ShopSection[] => {
    if ((entry.shop.Name ?? '').toLowerCase() !== MAIN_SHOP_NAME) {
      return [{ title: entry.shop.Name || 'Boutique', lines: toLines(entry.items) }];
    }
    const lastsLonger = (item: PrimeShopItem) => rotation !== null && (item.EndDate ?? 0) > rotation;
    return [
      { title: 'Featured', lines: toLines(entry.items.filter(lastsLonger)) },
      { title: 'Daily', lines: toLines(entry.items.filter((item) => !lastsLonger(item))) },
    ].filter((section) => section.lines.length > 0);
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
