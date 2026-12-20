import type { AdminSection } from './section';

const modules = import.meta.glob<{ default: AdminSection }>('./sections/*.section.tsx', { eager: true });

export const ADMIN_SECTIONS: readonly AdminSection[] = Object.values(modules)
  .map(module => module.default)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export const adminSectionOf = (id: string | undefined): AdminSection => ADMIN_SECTIONS.find(section => section.id === id) ?? ADMIN_SECTIONS[0];
