import { LogService } from '../../../shared/logs/logs.service';
import { LOG_FEATURE } from '../rocket-league.constants';
import { RlLogger } from '../rocket-league.types';
import { RlConfigRepository } from '../repositories/rl-config.repository';
import { RlShopSnapshotRepository } from '../repositories/rl-shop-snapshot.repository';
import { RlTestTournamentRepository } from '../repositories/rl-test-tournament.repository';
import { RlTournamentRepository } from '../repositories/rl-tournament.repository';
import { primeToken } from './prime.client';
import { RlDiscord, rlChannels } from './rl-discord.gateway';
import { RlServices, createRlServices } from './rl.services';
import { BotClient } from '../../../bot/client';
import { mintToPlayer } from '../../../shared/economy/wallet';
import { RlLinkRepository } from '../repositories/rl-link.repository';
import { RlPodiumRepository, RlRewardRepository } from '../repositories/rl-podium.repository';
import { RlRankDiscordAdapter } from './rl-rank.discord';
import { TakumiRankImages } from './rl-rank.renderer';
import { RlRankServices, createRlRankServices } from './rl-ranks.services';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { observedRanks } from './rank.rules';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import { memberCardLook } from '../../../shared/card-theme/member-card-look';

const log: RlLogger = (level, title, message) =>
  LogService[level](message, { feature: LOG_FEATURE, title }).catch(() => {});

let services: RlServices | null = null;
let rankServices: RlRankServices | null = null;

export function rlServices(): RlServices {
  services ??= createRlServices({
    token: isRocketLeagueEnabled() ? primeToken() : null,
    config: RlConfigRepository,
    tournaments: RlTournamentRepository,
    testTournaments: RlTestTournamentRepository,
    snapshots: RlShopSnapshotRepository,
    discord: RlDiscord,
    log,
    now: () => new Date(),
    cardLook: userId => memberCardLook(userId),
  });
  return services;
}

export function rlRankServices(): RlRankServices {
  if (!rankServices) {
    const discord = new RlRankDiscordAdapter(() => BotClient.getGuild(), rlChannels);
    rankServices = createRlRankServices({
      token: isRocketLeagueEnabled() ? primeToken() : null,
      links: RlLinkRepository,
      config: RlConfigRepository,
      podiums: RlPodiumRepository,
      rewards: RlRewardRepository,
      roles: discord,
      discord,
      images: TakumiRankImages,
      mint: mintToPlayer,
      log,
      now: () => new Date(),
      observeRanks: (members) => BotEventBus.emit('rocket-league:ranks:observed', {
        members: members.map((member) => ({ discordId: member.discordId, ranks: observedRanks(member.ranks) })),
      }),
      cardLook: userId => memberCardLook(userId),
    });
  }
  return rankServices;
}
