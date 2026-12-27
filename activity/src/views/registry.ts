import type { ActivityFeatures } from '../../../src/features/activity/activity.types';
import { byViewOrder, HOME_VIEW_ID, normalizeLaunchTarget, publicViews, type ActivityLaunchTarget } from '../../../src/features/activity/activity-views';
import { ARENA_VIEW_ID } from '../lib/arena-disciplines';
import { redirectTarget } from '../lib/view-redirects';
import type { ActivityView } from './view';

const modules = import.meta.glob<{ default: ActivityView }>('./*.view.tsx', { eager: true });

const ALL_VIEWS: readonly ActivityView[] = Object.values(modules)
  .map(module => module.default)
  .sort(byViewOrder);

/** Les vues de tous les membres. Une vue réservée aux admins n'apparaît que via `viewsFor(true)`. */
export const VIEWS: readonly ActivityView[] = publicViews(ALL_VIEWS);

const ROCKET_LEAGUE_VIEWS = new Set(['rocket-league', ARENA_VIEW_ID]);

const isEnabledView = (view: ActivityView, features?: ActivityFeatures) =>
  !ROCKET_LEAGUE_VIEWS.has(view.id) || (features?.rocketLeague ?? true);

export const viewsFor = (isAdmin: boolean, features?: ActivityFeatures): readonly ActivityView[] =>
  (isAdmin ? ALL_VIEWS : VIEWS).filter(view => isEnabledView(view, features));

export const menuViews = (views: readonly ActivityView[]): ActivityView[] => views.filter(view => view.menu !== false);

export const HOME_TARGET: ActivityLaunchTarget = { view: HOME_VIEW_ID, params: {} };

export function resolveTarget(raw: unknown, isAdmin = false, features?: ActivityFeatures): ActivityLaunchTarget {
  const target = normalizeLaunchTarget(raw, viewsFor(isAdmin, features));
  return target ? redirectTarget(target) : HOME_TARGET;
}

export const viewOf = (target: ActivityLaunchTarget, isAdmin = false, features?: ActivityFeatures): ActivityView => {
  const views = viewsFor(isAdmin, features);
  return views.find(view => view.id === target.view) ?? views.find(view => view.id === HOME_VIEW_ID)!;
};

export const hasView = (id: string | null | undefined, features?: ActivityFeatures): id is string =>
  Boolean(id && normalizeLaunchTarget({ view: id }, viewsFor(false, features)));
