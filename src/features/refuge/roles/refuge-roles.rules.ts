import { createHash } from 'node:crypto';
import { PermissionFlagsBits } from 'discord.js';
import {
  SELF_ROLE_CATEGORIES,
  type GuildRoleInfo,
  type SelfRole,
  type SelfRoleCandidate,
  type SelfRoleCatalog,
  type SelfRoleCategory,
  type SelfRoleGuild,
  type SelfRolePages,
} from './refuge-roles.types';

/** Limite Discord d'options par menu déroulant. */
export const ROLES_PER_PAGE = 25;
const MAX_LABEL_LENGTH = 100;

export type RoleEligibility = 'ok' | 'missing' | 'everyone' | 'managed' | 'protected' | 'privileged' | 'unmanageable';

/**
 * Un rôle en libre-service ne doit rien accorder de plus que @everyone : la moindre permission en plus
 * (ou Administrateur) l'écarte, même si un réglage le déclare.
 */
export function grantsExtraPermissions(role: Pick<GuildRoleInfo, 'permissions'>, everyonePermissions: bigint): boolean {
  if ((role.permissions & PermissionFlagsBits.Administrator) !== 0n) return true;
  return (role.permissions & ~everyonePermissions) !== 0n;
}

export function roleEligibility(roleId: string, guild: SelfRoleGuild, protectedIds: ReadonlySet<string>): RoleEligibility {
  if (roleId === guild.id) return 'everyone';
  const role = guild.role(roleId);
  if (!role) return 'missing';
  if (role.managed) return 'managed';
  if (protectedIds.has(roleId)) return 'protected';
  if (grantsExtraPermissions(role, guild.everyonePermissions)) return 'privileged';
  if (!guild.botCanManageRoles || role.position >= guild.botTopPosition) return 'unmanageable';
  return 'ok';
}

const emptyRoles = (): Record<SelfRoleCategory, SelfRole[]> =>
  Object.fromEntries(SELF_ROLE_CATEGORIES.map(category => [category, []])) as unknown as Record<SelfRoleCategory, SelfRole[]>;

const SNOWFLAKE = /^\d{17,20}$/;

/** Liste autorisée recalculée à chaque interaction : un rôle n'est proposé que s'il passe tous les contrôles. */
export function buildSelfRoleCatalog(candidates: readonly SelfRoleCandidate[], guild: SelfRoleGuild, protectedIds: ReadonlySet<string>): SelfRoleCatalog {
  const roles = emptyRoles();
  const seen = new Set<string>();
  let unmanageable = 0;
  const ordered = SELF_ROLE_CATEGORIES.flatMap(category => candidates.filter(candidate => candidate.category === category));
  for (const candidate of ordered) {
    if (!SNOWFLAKE.test(candidate.roleId) || seen.has(candidate.roleId)) continue;
    seen.add(candidate.roleId);
    const eligibility = roleEligibility(candidate.roleId, guild, protectedIds);
    if (eligibility === 'unmanageable') unmanageable += 1;
    if (eligibility !== 'ok') continue;
    roles[candidate.category].push({
      category: candidate.category,
      roleId: candidate.roleId,
      label: (candidate.label.trim() || guild.role(candidate.roleId)!.name).slice(0, MAX_LABEL_LENGTH),
      emoji: candidate.emoji ?? null,
      sideEffect: candidate.sideEffect,
    });
  }
  return { roles, unmanageable };
}

export const pageCount = (roles: readonly SelfRole[]) => Math.max(1, Math.ceil(roles.length / ROLES_PER_PAGE));

export const clampPage = (roles: readonly SelfRole[], page: number) => Math.min(Math.max(0, Math.trunc(page) || 0), pageCount(roles) - 1);

export function pageOf(roles: readonly SelfRole[], page: number): SelfRole[] {
  const start = clampPage(roles, page) * ROLES_PER_PAGE;
  return roles.slice(start, start + ROLES_PER_PAGE);
}

export function clampPages(catalog: SelfRoleCatalog, pages: SelfRolePages): SelfRolePages {
  return Object.fromEntries(SELF_ROLE_CATEGORIES.map(category => [category, clampPage(catalog.roles[category], pages[category])])) as SelfRolePages;
}

export const FIRST_PAGES: SelfRolePages = Object.fromEntries(SELF_ROLE_CATEGORIES.map(category => [category, 0])) as SelfRolePages;

/** Empreinte des rôles affichés dans un menu : si la liste change entre l'affichage et le choix, rien n'est appliqué. */
export function pageFingerprint(roles: readonly SelfRole[]): string {
  return createHash('sha256').update(roles.map(role => role.roleId).join(',')).digest('base64url').slice(0, 12);
}

export interface SelectionPlan {
  add: SelfRole[];
  remove: SelfRole[];
}

/** Seuls les rôles du menu soumis bougent : un rôle absent de cette page reste tel quel. */
export function planSelection(page: readonly SelfRole[], selected: readonly string[], has: (roleId: string) => boolean): SelectionPlan {
  const wanted = new Set(selected);
  return {
    add: page.filter(role => wanted.has(role.roleId) && !has(role.roleId)),
    remove: page.filter(role => !wanted.has(role.roleId) && has(role.roleId)),
  };
}
