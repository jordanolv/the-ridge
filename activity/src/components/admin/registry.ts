import type { ActivityFeatures } from '../../../../src/features/activity/activity.types';
import type { AdminSection } from './section';

const ROCKET_LEAGUE_SECTIONS = new Set(['rocket-league']);

const modules = import.meta.glob<{ default: AdminSection }>('./sections/*.section.tsx', { eager: true });

export const ADMIN_SECTIONS: readonly AdminSection[] = Object.values(modules)
  .map(module => module.default)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export const adminSectionsFor = (features?: ActivityFeatures): readonly AdminSection[] =>
  ADMIN_SECTIONS.filter(section => !ROCKET_LEAGUE_SECTIONS.has(section.id) || (features?.rocketLeague ?? true));

export const adminSectionOf = (id: string | undefined, features?: ActivityFeatures): AdminSection => {
  const sections = adminSectionsFor(features);
  return sections.find(section => section.id === id || (id !== undefined && section.aliases?.includes(id))) ?? sections[0];
};
