import type { Layout } from '../../engine/backdrop';
import type { CardNode } from '../../engine/elements';
import type { ProfileTheme } from '../../engine/themes';

/** La mise en page d'un onglet dans une autre DA : les données restent celles de son `load`. */
export interface TabLook<Data> {
  layout: Layout;
  build(data: Data, theme: ProfileTheme): CardNode;
}

export const defineTabLook = <Data>(look: TabLook<Data>) => look;
