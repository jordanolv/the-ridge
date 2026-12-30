import type { Renderer } from '@takumi-rs/core';
import { renderer2026 } from '../../../../../shared/visual-identity/renderer-2026';
import { brandImages, type ImageSource } from '../engine/assets';
import type { Layout } from '../engine/backdrop';
import type { CardNode } from '../engine/elements';
import { cardRenderer } from '../engine/renderer';
import { defaultTheme, type ProfileTheme } from '../engine/themes';
import type { ProfileTab } from '../tabs/tab';
import { LOOK_2026_TABS, look2026Images } from './2026';

export interface ResolvedLook<Data> {
  theme: ProfileTheme;
  layout: Layout;
  build(data: Data, theme: ProfileTheme): CardNode;
  renderer(): Promise<Renderer>;
  images(): ImageSource[];
}

const look2027 = <Data>(tab: ProfileTab<Data>, theme: ProfileTheme): ResolvedLook<Data> => ({
  theme,
  layout: tab.layout,
  build: tab.build,
  renderer: cardRenderer,
  images: brandImages,
});

/** Un onglet sans mise en page dans la DA du thème s'affiche dans le thème par défaut plutôt que d'échouer. */
export function resolveLook<Data>(tab: ProfileTab<Data>, theme: ProfileTheme): ResolvedLook<Data> {
  if (theme.look === '2027') return look2027(tab, theme);
  const look = LOOK_2026_TABS[tab.id];
  if (!look) return look2027(tab, defaultTheme());
  return { theme, layout: look.layout, build: look.build, renderer: renderer2026, images: look2026Images };
}
