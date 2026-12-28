import type { Client } from 'discord.js';
import { ActivityRolesConfigRepository } from '../../features/activity-roles/repositories/activity-roles-config.repository';
import { ChallengeRepository } from '../../features/challenges/repositories/challenge.repository';
import { ChatGamingService } from '../../features/chat-gaming/services/chat-gaming.service';
import { NOTIF_GAME_LABELS, NOTIF_GAMES } from '../../features/games-hub/games-hub.types';
import { GAMES } from '../../features/group/data/games';
import type { SelfRoleCandidate, SelfRoleDirectory, SelfRoleSideEffect } from '../../features/refuge/roles/refuge-roles.types';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { ColorRoleRepository } from '../../features/shop/repositories/color-role.repository';
import { gamesNotificationRoles } from '../games/games-notification-roles';
import { getGuildId } from '../guild';

const LEADING_EMOJI = /^(\p{Extended_Pictographic}\uFE0F?)\s+(.+)$/u;

function withEmoji(label: string): { label: string; emoji: string | null } {
  const match = LEADING_EMOJI.exec(label);
  return match ? { emoji: match[1], label: match[2] } : { label, emoji: null };
}

async function notificationCandidates(): Promise<SelfRoleCandidate[]> {
  const roles = await gamesNotificationRoles();
  return NOTIF_GAMES.flatMap(game => {
    const roleId = roles[game];
    return roleId ? [{ category: 'notifications' as const, roleId, ...withEmoji(NOTIF_GAME_LABELS[game]) }] : [];
  });
}

/** Comme la réaction 🔔 du forum gaming : prendre le rôle ajoute au fil du jeu, le rendre en retire. */
function gameThreadMembership(client: () => Client, threadId: string | undefined): SelfRoleSideEffect | undefined {
  if (!threadId) return undefined;
  const thread = async () => {
    const channel = await client().channels.fetch(threadId).catch(() => null);
    return channel?.isThread() ? channel : null;
  };
  return {
    async granted(userId) {
      await (await thread())?.members.add(userId);
    },
    async revoked(userId) {
      await (await thread())?.members.remove(userId);
    },
  };
}

async function gamingCandidates(client: () => Client): Promise<SelfRoleCandidate[]> {
  const config = await ChatGamingService.getChatGamingConfig();
  if (!config?.enabled) return [];
  const games = await ChatGamingService.getAllGames();
  return games
    .filter(game => game.roleId)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    .map(game => ({ category: 'gaming' as const, roleId: game.roleId!, label: game.name, emoji: '🎮', sideEffect: gameThreadMembership(client, game.threadId) }));
}

function groupCandidates(): SelfRoleCandidate[] {
  return GAMES.filter(game => game.roleId).map(game => ({ category: 'groups' as const, roleId: game.roleId, label: game.name, emoji: game.emoji }));
}

async function protectedRoleIds(): Promise<ReadonlySet<string>> {
  const [activity, rlRanks, colorRoles, challenges] = await Promise.all([
    ActivityRolesConfigRepository.get(),
    RlConfigRepository.getRankSettings(),
    ColorRoleRepository.roleIds(),
    ChallengeRepository.list(),
  ]);
  return new Set(
    [
      activity?.podiumRoleId,
      activity?.activeRoleId,
      activity?.regularRoleId,
      activity?.inactiveRoleId,
      ...rlRanks.rankRoles.map(rank => rank.roleId),
      ...colorRoles,
      ...challenges.map(challenge => challenge.validatorRoleId),
    ].filter((roleId): roleId is string => Boolean(roleId)),
  );
}

export function refugeSelfRoleDirectory(client: () => Client): SelfRoleDirectory {
  return {
    guildId: getGuildId,
    async candidates() {
      const [notifications, gaming] = await Promise.all([notificationCandidates(), gamingCandidates(client)]);
      return [...notifications, ...gaming, ...groupCandidates()];
    },
    protectedRoleIds,
  };
}
