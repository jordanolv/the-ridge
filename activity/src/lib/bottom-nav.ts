/** Au-delà, la barre du bas devient illisible à 390 px : les vues suivantes passent dans « Plus ». */
export const BOTTOM_NAV_SLOTS = 5;

/** Onglets fixes du mobile : une édition de l'Arène ne les déplace pas, elle s'ajoute en tête de « Plus ». */
export const PINNED_TAB_IDS = ['home', 'inventory', 'shop', 'tcg'] as const;

export function splitBottomNav<View extends { id: string }>(views: readonly View[]): { tabs: View[]; more: View[] } {
  const pinned = PINNED_TAB_IDS.flatMap(id => views.filter(view => view.id === id));
  const ordered = [...pinned, ...views.filter(view => !pinned.includes(view))];
  if (ordered.length <= BOTTOM_NAV_SLOTS) return { tabs: ordered, more: [] };
  return { tabs: ordered.slice(0, BOTTOM_NAV_SLOTS - 1), more: ordered.slice(BOTTOM_NAV_SLOTS - 1) };
}
