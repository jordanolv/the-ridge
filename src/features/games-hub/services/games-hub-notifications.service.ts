import type { ContainerBuilder } from 'discord.js';
import type { NotificationToggle } from '../games-hub-ids';
import { NOTIF_GAME_LABELS, NOTIF_GAMES, type NotificationRoles } from '../games-hub.types';
import { notificationsReply, type NotificationLine } from './games-hub-notifications.view';

export interface NotificationMember {
  roleExists(roleId: string): boolean;
  hasRole(roleId: string): boolean;
  addRole(roleId: string): Promise<void>;
  removeRole(roleId: string): Promise<void>;
}

export interface NotificationToggleResult {
  card: ContainerBuilder;
  error: Error | null;
}

const usableRole = (roles: NotificationRoles, game: keyof NotificationRoles, member: NotificationMember): string | null => {
  const roleId = roles[game];
  return roleId && member.roleExists(roleId) ? roleId : null;
};

export function notificationLines(roles: NotificationRoles, member: NotificationMember): NotificationLine[] {
  return NOTIF_GAMES.map(game => {
    const roleId = usableRole(roles, game, member);
    if (!roleId) return { game, state: 'unavailable' };
    return { game, state: member.hasRole(roleId) ? 'on' : 'off' };
  });
}

export function notificationsCard(roles: NotificationRoles, member: NotificationMember, notice: string | null = null): ContainerBuilder {
  return notificationsReply(notificationLines(roles, member), notice);
}

export async function toggleNotification(
  { game, enabled }: NotificationToggle,
  roles: NotificationRoles,
  member: NotificationMember,
): Promise<NotificationToggleResult> {
  const label = NOTIF_GAME_LABELS[game];
  const roleId = usableRole(roles, game, member);
  if (!roleId) {
    return { card: notificationsCard(roles, member, `⚠️ Le rôle de notification ${label} n’est pas configuré, préviens un admin.`), error: null };
  }
  try {
    if (member.hasRole(roleId) !== enabled) {
      await (enabled ? member.addRole(roleId) : member.removeRole(roleId));
    }
  } catch (error) {
    const notice = `⚠️ Impossible de modifier ton rôle ${label} : le bot n’a pas les droits nécessaires, préviens un admin.`;
    return { card: notificationsCard(roles, member, notice), error: error as Error };
  }
  const notice = enabled ? `✅ Tu seras pingé pour ${label}.` : `✅ Plus de ping pour ${label}.`;
  return { card: notificationsCard(roles, member, notice), error: null };
}
