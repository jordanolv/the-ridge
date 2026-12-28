import { SELF_ROLE_CATEGORIES, type SelfRoleCategory, type SelfRolePages } from './refuge-roles.types';

export const REFUGE_ROLES_PREFIX = 'refuge:roles:';

export interface RolesPick {
  category: SelfRoleCategory;
  pages: SelfRolePages;
  fingerprint: string;
}

export interface RolesPageTurn {
  pages: SelfRolePages;
}

const MAX_PAGE = 99;
const FINGERPRINT = /^[A-Za-z0-9_-]{1,32}$/;

const encodePages = (pages: SelfRolePages) => SELF_ROLE_CATEGORIES.map(category => pages[category]).join('.');

function decodePages(raw: string | undefined): SelfRolePages | null {
  const parts = raw?.split('.') ?? [];
  if (parts.length !== SELF_ROLE_CATEGORIES.length || !parts.every(part => /^\d{1,2}$/.test(part))) return null;
  const pages = parts.map(Number);
  if (pages.some(page => page > MAX_PAGE)) return null;
  return Object.fromEntries(SELF_ROLE_CATEGORIES.map((category, index) => [category, pages[index]])) as SelfRolePages;
}

const isCategory = (value: string | undefined): value is SelfRoleCategory => (SELF_ROLE_CATEGORIES as readonly string[]).includes(value ?? '');

export const isRefugeRolesId = (customId: string) => customId.startsWith(REFUGE_ROLES_PREFIX);

export const rolesPickId = ({ category, pages, fingerprint }: RolesPick) => `${REFUGE_ROLES_PREFIX}pick:${category}:${encodePages(pages)}:${fingerprint}`;

/** `target` distingue les boutons précédent / suivant, qui mènent parfois à la même page vue d'un autre menu. */
export const rolesPageId = (pages: SelfRolePages, target: string) => `${REFUGE_ROLES_PREFIX}page:${encodePages(pages)}:${target}`;

export function parseRolesPickId(customId: string): RolesPick | null {
  if (!isRefugeRolesId(customId)) return null;
  const [kind, category, rawPages, fingerprint, ...rest] = customId.slice(REFUGE_ROLES_PREFIX.length).split(':');
  if (kind !== 'pick' || rest.length || !isCategory(category) || !FINGERPRINT.test(fingerprint ?? '')) return null;
  const pages = decodePages(rawPages);
  return pages ? { category, pages, fingerprint } : null;
}

export function parseRolesPageId(customId: string): RolesPageTurn | null {
  if (!isRefugeRolesId(customId)) return null;
  const [kind, rawPages, target, ...rest] = customId.slice(REFUGE_ROLES_PREFIX.length).split(':');
  if (kind !== 'page' || rest.length || !target) return null;
  const pages = decodePages(rawPages);
  return pages ? { pages } : null;
}
