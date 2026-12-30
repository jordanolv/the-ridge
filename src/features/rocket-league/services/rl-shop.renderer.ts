import { type Node } from '@takumi-rs/core';
import type { CardLook } from '../../../shared/visual-identity/card-look';
import { ShopRenderer, ShopSnapshot } from '../rocket-league.types';
import { SHOP_ITEMS_PER_IMAGE, SHOP_MAX_IMAGES } from '../rocket-league.constants';
import { ridgeRenderer } from './rl-card.kit';
import { SHOP_IMAGE_WIDTH, shopPageHeight, shopPageNode, type ShopPage } from './rl-shop.card';
import { ShopImageSource } from './rl-shop.images';
import { shopPageDrawer2026 } from './look-2026/rl-images.2026';
import { chunk } from './shop.rules';

async function shopPageDrawer(): Promise<(page: ShopPage) => Promise<Buffer>> {
  const renderer = await ridgeRenderer();
  return async (page) => {
    const png = await renderer.render(shopPageNode(page) as Node, { width: SHOP_IMAGE_WIDTH, height: shopPageHeight(page.lines.length), format: 'png' });
    return Buffer.from(png);
  };
}

export class TakumiShopRenderer implements ShopRenderer {
  constructor(private readonly images: ShopImageSource) {}

  async render(snapshot: ShopSnapshot, sectionIndex: number, nowS: number, look?: CardLook): Promise<Buffer[]> {
    const section = snapshot.sections[sectionIndex];
    if (!section || section.lines.length === 0) throw new Error(`Section ${sectionIndex} vide`);
    const draw = look === '2026' ? await shopPageDrawer2026() : await shopPageDrawer();
    const pages = chunk(section.lines, SHOP_ITEMS_PER_IMAGE).slice(0, SHOP_MAX_IMAGES);

    return Promise.all(pages.map(async (lines, index) => draw({
      title: section.title,
      day: snapshot.day,
      endsAt: snapshot.endsAt,
      nowS,
      lines,
      images: await this.images.imagesFor(lines),
      page: index + 1,
      pages: pages.length,
    })));
  }
}
