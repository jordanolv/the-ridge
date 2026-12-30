import type { ActivityFeatures } from '../../../src/features/activity/activity.types';
import type { ActivityLaunchTarget } from '../../../src/features/activity/activity-views';

export const ARENA_VIEW_ID = 'arena';

export interface ArenaDisciplineEntry {
  id: string;
  label: string;
  feature: keyof ActivityFeatures;
}

const ARENA_DISCIPLINES: readonly ArenaDisciplineEntry[] = [{ id: 'rocket-league', label: '🚗 Rocket League', feature: 'rocketLeague' }];

export const arenaDisciplines = (features?: ActivityFeatures): ArenaDisciplineEntry[] => ARENA_DISCIPLINES.filter(discipline => features?.[discipline.feature] ?? true);

export const arenaDisciplineIds = (features?: ActivityFeatures): string[] => arenaDisciplines(features).map(discipline => discipline.id);

export const arenaTarget = (discipline: string, params: Record<string, string> = {}): ActivityLaunchTarget => ({
  view: ARENA_VIEW_ID,
  params: { ...params, discipline },
});

/** Boutons Discord publiés quand l’Arène était un onglet de Rocket League : `rocket-league?section=kickoff&…`. */
export function withoutLegacyArenaTab(target: ActivityLaunchTarget): ActivityLaunchTarget {
  if (target.view !== 'rocket-league' || target.params.section !== 'kickoff') return target;
  const { section: _section, ...focus } = target.params;
  return arenaTarget('rocket-league', focus);
}
