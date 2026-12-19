import { byViewOrder, HOME_VIEW_ID, normalizeLaunchTarget, type ActivityLaunchTarget } from '../../../src/features/activity/activity-views';
import type { ActivityView } from './view';

const modules = import.meta.glob<{ default: ActivityView }>('./*.view.tsx', { eager: true });

export const VIEWS: readonly ActivityView[] = Object.values(modules)
  .map(module => module.default)
  .sort(byViewOrder);

export const HOME_TARGET: ActivityLaunchTarget = { view: HOME_VIEW_ID, params: {} };

export const resolveTarget = (raw: unknown): ActivityLaunchTarget => normalizeLaunchTarget(raw, VIEWS) ?? HOME_TARGET;

export const viewOf = (target: ActivityLaunchTarget): ActivityView => VIEWS.find(view => view.id === target.view) ?? VIEWS.find(view => view.id === HOME_VIEW_ID)!;

export const hasView = (id: string | null | undefined): id is string => Boolean(id && VIEWS.some(view => view.id === id));
