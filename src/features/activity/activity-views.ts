export interface ActivityViewDefinition {
  id: string;
  label: string;
  emoji: string;
  order: number;
  params?: readonly string[];
  /** Identifiants courts qui ouvrent cette vue avec des paramètres imposés : boutons déjà publiés (`activity:open:packs`) et Refuge s'en servent. */
  aliases?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  audience?: 'admins';
  /** `false` : ouverte depuis le menu de l'Activity, sans bouton dans le panneau `/panneau-activite` déjà publié. */
  panel?: false;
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

const aliasesOf = (view: ActivityViewDefinition) => Object.keys(view.aliases ?? {});

export function defineActivityView<const T extends ActivityViewDefinition>(view: T): T {
  for (const id of [view.id, ...aliasesOf(view)]) {
    if (!VIEW_ID.test(id)) throw new Error(`Identifiant de vue Activity invalide : ${id}`);
  }
  for (const [alias, preset] of Object.entries(view.aliases ?? {})) {
    if (Object.keys(preset).some(name => !view.params?.includes(name))) throw new Error(`Alias ${alias} : paramètre non prévu par la vue ${view.id}`);
  }
  return view;
}

export const launchableViewIds = (views: readonly ActivityViewDefinition[]): string[] => views.flatMap(view => [view.id, ...aliasesOf(view)]);

function resolveViewId(view: unknown, views: readonly ActivityViewDefinition[]) {
  const definition = views.find(candidate => candidate.id === view);
  if (definition) return { definition, preset: {} };
  const owner = views.find(candidate => typeof view === 'string' && aliasesOf(candidate).includes(view));
  return owner ? { definition: owner, preset: owner.aliases![view as string] } : null;
}

export function normalizeLaunchTarget(raw: unknown, views: readonly ActivityViewDefinition[]): ActivityLaunchTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const { view, params } = raw as { view?: unknown; params?: unknown };
  const resolved = resolveViewId(view, views);
  if (!resolved) return null;
  const { definition, preset } = resolved;

  const allowed = definition.params ?? [];
  const clean: Record<string, string> = {};
  if (params !== undefined && params !== null) {
    if (typeof params !== 'object') return null;
    for (const [name, value] of Object.entries(params)) {
      if (!allowed.includes(name) || typeof value !== 'string' || !PARAM_VALUE.test(value)) return null;
      clean[name] = value;
    }
  }
  return { view: definition.id, params: { ...clean, ...preset } };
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
