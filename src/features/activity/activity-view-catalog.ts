import fs from 'fs';
import path from 'path';
import { byViewOrder, publicViews, type ActivityViewDefinition } from './activity-views';

const VIEWS_DIR = path.join(__dirname, 'views');
const VIEW_FILE = /\.view\.(ts|js)$/;

let catalog: ActivityViewDefinition[] | null = null;
let publicCatalog: ActivityViewDefinition[] | null = null;

export function allActivityViews(): readonly ActivityViewDefinition[] {
  catalog ??= loadViews();
  return catalog;
}

/** Les vues ouvertes à tous les membres : seules celles-ci peuvent servir de bouton, de cible de lancement ou de raccourci. */
export function activityViews(): readonly ActivityViewDefinition[] {
  publicCatalog ??= publicViews(allActivityViews());
  return publicCatalog;
}

function loadViews(): ActivityViewDefinition[] {
  const views = fs
    .readdirSync(VIEWS_DIR)
    .filter(file => VIEW_FILE.test(file))
    .map(file => require(path.join(VIEWS_DIR, file)).default as ActivityViewDefinition);

  const ids = new Set<string>();
  for (const view of views) {
    if (ids.has(view.id)) throw new Error(`Vue Activity déclarée deux fois : ${view.id}`);
    ids.add(view.id);
  }
  return views.sort(byViewOrder);
}
