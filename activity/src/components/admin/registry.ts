import type { ActivityFeatures } from '../../../../src/features/activity/activity.types';
import type { AdminSection } from './section';

const modules = import.meta.glob<{ default: AdminSection }>('./sections/*.section.tsx', { eager: true });

export const ADMIN_SECTIONS: readonly AdminSection[] = Object.values(modules)
  .map(module => module.default)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export const adminSectionsFor = (features?: ActivityFeatures): readonly AdminSection[] =>
  ADMIN_SECTIONS.filter(section => section.id !== 'rocket-league' || (features?.rocketLeague ?? true));

export const adminSectionOf = (id: string | undefined, features?: ActivityFeatures): AdminSection => {
  const sections = adminSectionsFor(features);
  return sections.find(section => section.id === id) ?? sections[0];
};
