import type { BotClient } from '../../../../bot/client';
import { challengeServices } from '../../../../features/challenges/services/challenge.runtime';
import type { ChallengeServices } from '../../../../features/challenges/services/challenge.services';
import type { GuildMeta } from '../../../admin/admin-sections.types';
import { createGuildChannel, loadGuildMeta, type ChannelCreation } from '../../../admin/guild-meta';
import { gamesHubRouteDeps, type GamesHubRouteDeps } from '../../games-hub.route';
import { refugeRouteDeps, type RefugeRouteDeps } from '../../refuge.route';
import { rocketLeagueRouteDeps, type RocketLeagueRouteDeps } from '../../rocket-league.route';

export interface GuildAdminDeps {
  meta: () => GuildMeta | null;
  createChannel: (body: { name?: unknown; type?: unknown }) => Promise<ChannelCreation>;
}

export interface ActivityAdminServices {
  guild: GuildAdminDeps;
  refuge: RefugeRouteDeps;
  gamesHub: GamesHubRouteDeps;
  challenges: () => ChallengeServices;
  rocketLeague: RocketLeagueRouteDeps;
}

export function activityAdminServices(client: BotClient): ActivityAdminServices {
  return {
    guild: { meta: () => loadGuildMeta(client), createChannel: body => createGuildChannel(client, body) },
    refuge: refugeRouteDeps(client),
    gamesHub: gamesHubRouteDeps(client),
    challenges: challengeServices,
    rocketLeague: rocketLeagueRouteDeps(),
  };
}
