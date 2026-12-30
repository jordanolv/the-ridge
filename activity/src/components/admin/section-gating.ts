import type { ActivityFeatures } from '../../../../src/features/activity/activity.types';

const ROCKET_LEAGUE_SECTIONS = new Set(['rocket-league', 'arena']);

export const sectionAvailable = (id: string, features?: ActivityFeatures): boolean =>
  !ROCKET_LEAGUE_SECTIONS.has(id) || (features?.rocketLeague ?? true);
