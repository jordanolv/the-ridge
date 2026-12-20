import { byViewOrder, HOME_VIEW_ID, normalizeLaunchTarget, publicViews, type ActivityLaunchTarget } from '../../../src/features/activity/activity-views';
import type { ActivityView } from './view';

const modules = import.meta.glob<{ default: ActivityView }>('./*.view.tsx', { eager: true });

const ALL_VIEWS: readonly ActivityView[] = Object.values(modules)
  .map(module => module.default)
  .sort(byViewOrder);

/** Les vues de tous les membres. Une vue réservée aux admins n'apparaît que via `viewsFor(true)`. */
export const VIEWS: readonly ActivityView[] = publicViews(ALL_VIEWS);

export const viewsFor = (isAdmin: boolean): readonly ActivityView[] => (isAdmin ? ALL_VIEWS : VIEWS);

export const HOME_TARGET: ActivityLaunchTarget = { view: HOME_VIEW_ID, params: {} };

export const resolveTarget = (raw: unknown, isAdmin = false): ActivityLaunchTarget => normalizeLaunchTarget(raw, viewsFor(isAdmin)) ?? HOME_TARGET;

export const viewOf = (target: ActivityLaunchTarget, isAdmin = false): ActivityView => {
  const views = viewsFor(isAdmin);
  return views.find(view => view.id === target.view) ?? views.find(view => view.id === HOME_VIEW_ID)!;
};

export const hasView = (id: string | null | undefined): id is string => Boolean(id && VIEWS.some(view => view.id === id));
