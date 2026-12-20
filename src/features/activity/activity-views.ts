export interface ActivityViewDefinition {
  id: string;
  label: string;
  emoji: string;
  order: number;
  params?: readonly string[];
  audience?: 'admins';
}

export interface ActivityLaunchTarget {
  view: string;
  params: Record<string, string>;
}

export const HOME_VIEW_ID = 'home';
export const LAUNCH_BUTTON_PREFIX = 'activity:open:';

const VIEW_ID = /^[a-z][a-z-]{0,23}$/;
const PARAM_VALUE = /^[\w-]{1,32}$/;
const CUSTOM_ID_MAX_LENGTH = 100;

export function defineActivityView<const T extends ActivityViewDefinition>(view: T): T {
  if (!VIEW_ID.test(view.id)) throw new Error(`Identifiant de vue Activity invalide : ${view.id}`);
  return view;
}

export function normalizeLaunchTarget(raw: unknown, views: readonly ActivityViewDefinition[]): ActivityLaunchTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const { view, params } = raw as { view?: unknown; params?: unknown };
  const definition = views.find(candidate => candidate.id === view);
  if (!definition) return null;

  const allowed = definition.params ?? [];
  const clean: Record<string, string> = {};
  if (params !== undefined && params !== null) {
    if (typeof params !== 'object') return null;
    for (const [name, value] of Object.entries(params)) {
      if (!allowed.includes(name) || typeof value !== 'string' || !PARAM_VALUE.test(value)) return null;
      clean[name] = value;
    }
  }
  return { view: definition.id, params: clean };
}

export function launchButtonId(target: ActivityLaunchTarget): string {
  const query = new URLSearchParams(target.params).toString();
  const customId = `${LAUNCH_BUTTON_PREFIX}${target.view}${query ? `?${query}` : ''}`;
  if (customId.length > CUSTOM_ID_MAX_LENGTH) throw new Error(`customId trop long pour la vue ${target.view}`);
  return customId;
}

export const isLaunchButtonId = (customId: string) => customId.startsWith(LAUNCH_BUTTON_PREFIX);

export function parseLaunchButtonId(customId: string, views: readonly ActivityViewDefinition[]): ActivityLaunchTarget | null {
  if (!isLaunchButtonId(customId)) return null;
  const [view, query = ''] = customId.slice(LAUNCH_BUTTON_PREFIX.length).split('?', 2);
  return normalizeLaunchTarget({ view, params: Object.fromEntries(new URLSearchParams(query)) }, views);
}

export const isAdminOnlyView = (view: Pick<ActivityViewDefinition, 'audience'>) => view.audience === 'admins';

/** Panneaux, boutons de lancement et raccourcis sont publics : une vue réservée aux admins n'y figure jamais. */
export const publicViews = <T extends ActivityViewDefinition>(views: readonly T[]): T[] => views.filter(view => !isAdminOnlyView(view));

export const byViewOrder = (a: ActivityViewDefinition, b: ActivityViewDefinition) =>
  a.order - b.order || a.id.localeCompare(b.id);
