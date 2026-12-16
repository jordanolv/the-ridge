import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Renderer, type Node } from '@takumi-rs/core';
import { ShopRenderer, ShopSnapshot } from '../rocket-league.types';
import { SHOP_ITEMS_PER_IMAGE, SHOP_MAX_IMAGES } from '../rocket-league.constants';
import { FONT_FAMILY, SHOP_IMAGE_WIDTH, shopPageHeight, shopPageNode } from './rl-shop.card';
import { ShopImageSource } from './rl-shop.images';
import { chunk } from './shop.rules';

const FONTS = [
  { weight: 400, file: 'Roboto-Regular.ttf' },
  { weight: 700, file: 'Roboto-Bold.ttf' },
  { weight: 900, file: 'Roboto-Black.ttf' },
] as const;

const BACKGROUND_SRC = 'ridge:background';

const asset = (...parts: string[]) => path.join(process.cwd(), 'assets', ...parts);

async function createRenderer(): Promise<Renderer> {
  const renderer = new Renderer();
  for (const font of FONTS) {
    await renderer.registerFont({ name: FONT_FAMILY, weight: font.weight, data: await readFile(asset('fonts', font.file)) });
  }
  return renderer;
}

export class TakumiShopRenderer implements ShopRenderer {
  private renderer: Promise<Renderer> | null = null;
  private logo: Promise<Buffer | null> | null = null;
  private background: Promise<Buffer | null> | null = null;

  constructor(private readonly images: ShopImageSource) {}

  private instance(): Promise<Renderer> {
    if (!this.renderer) {
      this.renderer = createRenderer();
      this.renderer.catch(() => (this.renderer = null));
    }
    return this.renderer;
  }

  private brandLogo(): Promise<Buffer | null> {
    this.logo ??= readFile(asset('profile-card', 'logo.png')).catch(() => null);
    return this.logo;
  }

  private brandBackground(): Promise<Buffer | null> {
    this.background ??= readFile(asset('cards', 'classique.svg')).catch(() => null);
    return this.background;
  }

  async render(snapshot: ShopSnapshot, sectionIndex: number, nowS: number): Promise<Buffer[]> {
    const section = snapshot.sections[sectionIndex];
    if (!section || section.lines.length === 0) throw new Error(`Section ${sectionIndex} vide`);
    const [renderer, logo, background] = await Promise.all([this.instance(), this.brandLogo(), this.brandBackground()]);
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
