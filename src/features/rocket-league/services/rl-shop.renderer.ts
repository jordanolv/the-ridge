import { type Node } from '@takumi-rs/core';
import { ShopRenderer, ShopSnapshot } from '../rocket-league.types';
import { SHOP_ITEMS_PER_IMAGE, SHOP_MAX_IMAGES } from '../rocket-league.constants';
import { BACKGROUND_SRC, ridgeBackground, ridgeRenderer } from './rl-card.kit';
import { SHOP_IMAGE_WIDTH, shopPageHeight, shopPageNode } from './rl-shop.card';
import { ShopImageSource } from './rl-shop.images';
import { shopLogo } from './rl-shop.logo';
import { chunk } from './shop.rules';

export class TakumiShopRenderer implements ShopRenderer {
  constructor(private readonly images: ShopImageSource) {}

  async render(snapshot: ShopSnapshot, sectionIndex: number, nowS: number): Promise<Buffer[]> {
    const section = snapshot.sections[sectionIndex];
    if (!section || section.lines.length === 0) throw new Error(`Section ${sectionIndex} vide`);
    const [renderer, logo, background] = await Promise.all([ridgeRenderer(), shopLogo(), ridgeBackground()]);
    const images = background ? [{ src: BACKGROUND_SRC, data: background }] : [];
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
        logo,
        background: background ? BACKGROUND_SRC : null,
      });
      const height = shopPageHeight(lines.length);
      const png = await renderer.render(node as Node, { width: SHOP_IMAGE_WIDTH, height, format: 'png', images });
      return Buffer.from(png);
    }));
  }
}
