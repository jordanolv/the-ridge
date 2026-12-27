import type { ActivityLaunchTarget } from '../../../src/features/activity/activity-views';
import { withoutLegacyArenaTab } from './arena-disciplines.ts';

export const TCG_VIEW_ID = 'tcg';
export const TCG_PEAK_HUNTERS_SECTION = 'peak-hunters';
export const STATS_VIEW_ID = 'stats';
export const STATS_LEADERBOARDS_SECTION = 'leaderboards';
const PEAK_HUNTERS_VIEW_ID = 'peak-hunters';
const LEADERBOARDS_VIEW_ID = 'leaderboards';

const defined = (params: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined));

/**
 * Peak Hunters et Classements ne sont plus des entrées du menu mais des sous-onglets de Ridge TCG et de Stats :
 * les boutons Discord, alias et liens internes qui les visent y mènent.
 */
export function redirectTarget(target: ActivityLaunchTarget): ActivityLaunchTarget {
  const { view, params } = target;
  if (view === PEAK_HUNTERS_VIEW_ID) return { view: TCG_VIEW_ID, params: defined({ section: TCG_PEAK_HUNTERS_SECTION, tab: params.section, user: params.user }) };
  if (view === LEADERBOARDS_VIEW_ID) return { view: STATS_VIEW_ID, params: defined({ section: STATS_LEADERBOARDS_SECTION, board: params.board }) };
  return withoutLegacyArenaTab(target);
}
