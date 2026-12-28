import type { ContainerBuilder } from 'discord.js';
import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import type { RolesPick } from './refuge-roles-id';
import { buildSelfRoleCatalog, clampPages, pageFingerprint, pageOf, planSelection } from './refuge-roles.rules';
import type { SelfRole, SelfRoleCatalog, SelfRoleDirectory, SelfRoleGuild, SelfRoleMember, SelfRolePages } from './refuge-roles.types';
import { rolesMenu } from './refuge-roles.view';

export interface RefugeRolesDeps {
  directory: SelfRoleDirectory;
  guild(guildId: string): Promise<SelfRoleGuild | null>;
  /** Relu à chaque interaction (pas de cache) : un autre système a pu changer les rôles entre-temps. */
  member(guildId: string, userId: string): Promise<SelfRoleMember | null>;
}

export type RolesOutcome =
  | { status: 'ok'; card: ContainerBuilder; failures: RoleFailure[] }
  | { status: 'refused'; message: string };

export interface RoleFailure {
  roleId: string;
  error: Error;
}

export const WRONG_GUILD_MESSAGE = '🚫 Les rôles en libre-service ne se gèrent que sur le serveur principal.';
export const NOT_MEMBER_MESSAGE = '❓ Impossible de retrouver ton profil sur le serveur, réessaie dans un instant.';
export const STALE_MENU_NOTICE = '⚠️ La liste de ce menu a changé depuis son affichage : rien n’a été modifié, vérifie ta sélection et recommence.';
export const INVALID_CHOICE_NOTICE = '⚠️ Ce choix n’est pas autorisé : rien n’a été modifié.';
export const NO_CHANGE_NOTICE = '-# Aucun changement.';

const mentions = (roles: readonly SelfRole[]) => roles.map(role => `<@&${role.roleId}>`).join(', ');

function summary(added: SelfRole[], removed: SelfRole[], failed: SelfRole[]): string {
  const lines = [
    added.length ? `✅ Ajouté : ${mentions(added)}` : null,
    removed.length ? `➖ Retiré : ${mentions(removed)}` : null,
    failed.length ? `⚠️ Impossible de modifier ${mentions(failed)} : le bot n’a pas pu le faire, préviens un admin.` : null,
  ].filter((line): line is string => Boolean(line));
  return lines.length ? lines.join('\n') : NO_CHANGE_NOTICE;
}

export class RefugeRolesService {
  private readonly queue = new KeyedQueue();

  constructor(private readonly deps: RefugeRolesDeps) {}

  menu(guildId: string, userId: string, pages: SelfRolePages, notice: string | null = null): Promise<RolesOutcome> {
    return this.serialized(guildId, userId, async ({ catalog, member }) => ({
      status: 'ok',
      card: rolesMenu(catalog, pages, roleId => member.has(roleId), notice),
      failures: [],
    }));
  }

  apply(guildId: string, userId: string, pick: RolesPick, selected: readonly string[]): Promise<RolesOutcome> {
    return this.serialized(guildId, userId, async ({ catalog, member }) => {
      const pages = clampPages(catalog, pick.pages);
      const page = pageOf(catalog.roles[pick.category], pages[pick.category]);
      const render = (notice: string, failures: RoleFailure[] = []): RolesOutcome => ({
        status: 'ok',
        card: rolesMenu(catalog, pages, roleId => member.has(roleId), notice),
        failures,
      });

      if (pages[pick.category] !== pick.pages[pick.category] || pageFingerprint(page) !== pick.fingerprint) return render(STALE_MENU_NOTICE);
      const allowed = new Set(page.map(role => role.roleId));
      if (selected.some(roleId => !allowed.has(roleId))) return render(INVALID_CHOICE_NOTICE);

      const plan = planSelection(page, selected, roleId => member.has(roleId));
      const failures: RoleFailure[] = [];
      const done = { added: [] as SelfRole[], removed: [] as SelfRole[], failed: [] as SelfRole[] };
      for (const [role, grant] of [...plan.add.map(role => [role, true] as const), ...plan.remove.map(role => [role, false] as const)]) {
        try {
          await (grant ? member.add(role.roleId) : member.remove(role.roleId));
        } catch (error) {
          done.failed.push(role);
          failures.push({ roleId: role.roleId, error: error as Error });
          continue;
        }
        (grant ? done.added : done.removed).push(role);
        await (grant ? role.sideEffect?.granted(userId) : role.sideEffect?.revoked(userId))?.catch(error => {
          failures.push({ roleId: role.roleId, error: error as Error });
        });
      }
      return render(summary(done.added, done.removed, done.failed), failures);
    });
  }

  /** Une interaction à la fois par membre : deux menus validés coup sur coup ne se basent jamais sur un état périmé. */
  private serialized(
    guildId: string,
    userId: string,
    task: (context: { catalog: SelfRoleCatalog; member: SelfRoleMember }) => Promise<RolesOutcome>,
  ): Promise<RolesOutcome> {
    return this.queue.run(`${guildId}:${userId}`, async () => {
      if (guildId !== this.deps.directory.guildId()) return { status: 'refused', message: WRONG_GUILD_MESSAGE };
      const [guild, candidates, protectedIds] = await Promise.all([this.deps.guild(guildId), this.deps.directory.candidates(), this.deps.directory.protectedRoleIds()]);
      if (!guild) return { status: 'refused', message: WRONG_GUILD_MESSAGE };
      const member = await this.deps.member(guildId, userId);
      if (!member) return { status: 'refused', message: NOT_MEMBER_MESSAGE };
      return task({ catalog: buildSelfRoleCatalog(candidates, guild, protectedIds), member });
    });
  }
}
