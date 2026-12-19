import type { Client } from 'discord.js';
import { loadGamesOverview, type ChannelAccess } from '../../../shared/games/games-overview.runtime';
import { getGuildId } from '../../../shared/guild';
import type { GamesSummary } from '../games.types';
import { activityContextDeps } from './activity-context.runtime';
import { buildGamesSummary } from './activity-games';

function channelAccess(client: Client, userId: string, guildId: string): ChannelAccess {
  const { canAccess } = activityContextDeps(client);
  const seen = new Map<string, Promise<boolean>>();
  return channelId => {
    if (!channelId) return Promise.resolve(false);
    let allowed = seen.get(channelId);
    if (!allowed) {
      allowed = canAccess(userId, { guildId, channelId }).catch(() => false);
      seen.set(channelId, allowed);
    }
    return allowed;
  };
}

export const ActivityGamesService = {
  async summary(client: Client, userId: string): Promise<GamesSummary> {
    const guildId = getGuildId();
    const overview = await loadGamesOverview(guildId, userId, channelAccess(client, userId, guildId));
    return buildGamesSummary(overview);
  },
};
