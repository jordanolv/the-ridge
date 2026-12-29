import type { Node } from '@takumi-rs/core';
import { backdrop } from './engine/backdrop';
import { withEmojis } from './engine/emoji';
import { CARD_HEIGHT, CARD_WIDTH } from './engine/geometry';
import { listThemes, type ProfileTheme } from './engine/themes';
import { resolveLook } from './looks';
import { TABS, type TabTarget } from './tabs';
import type { ProfileTab } from './tabs/tab';

export class ProfileCardService {
  /** `theme` est celui de la personne qui demande la carte, pas forcément celui du profil affiché. */
  static async render<Data>(tab: ProfileTab<Data>, target: TabTarget, theme: ProfileTheme): Promise<{ image: Buffer; data: Data }> {
    const look = resolveLook(tab, theme);
    const [data] = await Promise.all([tab.load(target), backdrop(look.theme, look.layout)]);
    return { image: await this.draw(tab, data, theme), data };
  }

  /** Le rendu seul, à partir de données déjà chargées : c'est ce que testent les onglets. */
  static async draw<Data>(tab: ProfileTab<Data>, data: Data, theme: ProfileTheme): Promise<Buffer> {
    const look = resolveLook(tab, theme);
    const [renderer, background] = await Promise.all([look.renderer(), backdrop(look.theme, look.layout)]);
    const node = await withEmojis(look.build(data, look.theme));

    return renderer.render(node as Node, {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      format: 'png',
      images: [background, ...look.images()],
    });
  }

  /** Prépare polices, images de marque et fonds de chaque thème × onglet, pour qu'aucun /me ne les paie. */
  static async warmUp(): Promise<void> {
    await Promise.all([
      ...listThemes().flatMap(theme =>
        TABS.map(tab => {
          const look = resolveLook(tab, theme);
          look.images();
          return backdrop(look.theme, look.layout);
        }),
      ),
      ...TABS.map(tab => tab.prepare?.()),
    ]);
  }
}
