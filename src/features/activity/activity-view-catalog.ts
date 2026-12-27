import fs from 'fs';
import path from 'path';
import { isRocketLeagueEnabled } from '../../shared/config/features';
import { byViewOrder, launchableViewIds, publicViews, type ActivityViewDefinition } from './activity-views';

const VIEWS_DIR = path.join(__dirname, 'views');
const VIEW_FILE = /\.view\.(ts|js)$/;

let rawViews: ActivityViewDefinition[] | null = null;

function isViewEnabled(view: ActivityViewDefinition, env: NodeJS.ProcessEnv = process.env): boolean {
  if (view.id === 'rocket-league' || view.id === 'arena') return isRocketLeagueEnabled(env);
  return true;
}

export function allActivityViews(env: NodeJS.ProcessEnv = process.env): readonly ActivityViewDefinition[] {
  rawViews ??= loadViews();
  return rawViews.filter(view => isViewEnabled(view, env));
}

/** Les vues ouvertes à tous les membres : seules celles-ci peuvent servir de bouton, de cible de lancement ou de raccourci. */
export function activityViews(env: NodeJS.ProcessEnv = process.env): readonly ActivityViewDefinition[] {
  return publicViews(allActivityViews(env));
}

function loadViews(): ActivityViewDefinition[] {
  const views = fs
    .readdirSync(VIEWS_DIR)
    .filter(file => VIEW_FILE.test(file))
    .map(file => require(path.join(VIEWS_DIR, file)).default as ActivityViewDefinition);

  const ids = new Set<string>();
  for (const id of launchableViewIds(views)) {
    if (ids.has(id)) throw new Error(`Vue Activity déclarée deux fois : ${id}`);
    ids.add(id);
  }
  return views.sort(byViewOrder);
}
