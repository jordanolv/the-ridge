import { type Node } from '@takumi-rs/core';
import { ShopRenderer, ShopSnapshot } from '../rocket-league.types';
import { SHOP_ITEMS_PER_IMAGE, SHOP_MAX_IMAGES } from '../rocket-league.constants';
import { ridgeRenderer } from './rl-card.kit';
import { SHOP_IMAGE_WIDTH, shopPageHeight, shopPageNode } from './rl-shop.card';
import { ShopImageSource } from './rl-shop.images';
import { chunk } from './shop.rules';

export class TakumiShopRenderer implements ShopRenderer {
  constructor(private readonly images: ShopImageSource) {}

  async render(snapshot: ShopSnapshot, sectionIndex: number, nowS: number): Promise<Buffer[]> {
    const section = snapshot.sections[sectionIndex];
    if (!section || section.lines.length === 0) throw new Error(`Section ${sectionIndex} vide`);
    const renderer = await ridgeRenderer();
    const pages = chunk(section.lines, SHOP_ITEMS_PER_IMAGE).slice(0, SHOP_MAX_IMAGES);

    return Promise.all(pages.map(async (lines, index) => {
      const node = shopPageNode({
        title: section.title,
        day: snapshot.day,
        endsAt: snapshot.endsAt,
        nowS,
        lines,
        images: await this.images.imagesFor(lines),
        page: index + 1,
        pages: pages.length,
      });
      const height = shopPageHeight(lines.length);
      const png = await renderer.render(node as Node, { width: SHOP_IMAGE_WIDTH, height, format: 'png' });
      return Buffer.from(png);
    }));
  }
}
