import { PrimePaint, PrimeProduct, PrimeShop, PrimeShopCatalogue, PrimeShopItem, ShopLine, ShopSection } from '../rocket-league.types';
import { FEATURED_SHOP_TYPE } from '../rocket-league.constants';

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

export function shopSignature(active: ActiveShop[]): string {
  return active.flatMap((entry) => entry.items.map((item) => item.ShopItemID)).sort((a, b) => a - b).join(',');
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

function itemPrice(item: PrimeShopItem): { price: number | null; currencyId: number | null } {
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
  const name = item.Title || (first ? productName(product, first.ProductID) : `Offre #${item.ShopItemID}`);
  const paintId = Number(first?.Attributes?.find((attribute) => attribute.Key === 'Painted')?.Value);
  const extras = deliverables.length > 1 ? `+${deliverables.length - 1} objet(s)` : null;
  const detail = [product?.SlotLabel, product?.QualityLabel, paints.get(paintId), extras].filter(Boolean).join(' · ') || null;
  return { name, detail, ...itemPrice(item) };
}

export function shopSections(active: ActiveShop[], products: PrimeProduct[], paints: PrimePaint[]): ShopSection[] {
  const productsById = new Map(products.map((product) => [product.ID, product]));
  const paintsById = new Map(paints.map((paint) => [paint.ID, paint.Label]));
  return active.map((entry) => ({
    shopName: entry.shop.Name || 'Boutique',
    lines: entry.items.map((item) => itemLine(item, productsById, paintsById)),
  }));
}
