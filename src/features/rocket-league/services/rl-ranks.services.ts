import { DEFAULT_CARD_LOOK, type CardLook } from '../../../shared/visual-identity/card-look';
import { PrimePlayersApi, RankRolesGateway, RlLinkStore, RlPodiumStore, RlRankConfigStore, RlRankDiscord, RlRankImages, RlRewardStore } from '../rl-ranks.types';
import { RlLogger } from '../rocket-league.types';
import { PrimeHttpClient, describePrimeError } from './prime.client';
import { MintReward, RlPodiumService } from './rl-podium.service';
import { RlPlayerData } from './rl-player-data';
import { RlRanksService } from './rl-ranks.service';
import { RankedMember } from './ranking.rules';

export interface RlRankServiceDeps {
  token: string | null;
  prime?: PrimePlayersApi;
  links: RlLinkStore;
  config: RlRankConfigStore;
  podiums: RlPodiumStore;
  rewards: RlRewardStore;
  roles: RankRolesGateway;
  discord: RlRankDiscord;
  images: RlRankImages;
  mint: MintReward;
  log: RlLogger;
  now: () => Date;
  sleep?: (ms: number) => Promise<void>;
  observeRanks?: (members: RankedMember[]) => void;
  cardLook?: (userId: string) => Promise<CardLook>;
}

export interface RlRankServices {
  enabled: boolean;
  ranks: RlRanksService;
  podium: RlPodiumService;
  images: RlRankImages;
  discord: RlRankDiscord;
  /** DA des cartes demandées par ce membre ; une lecture ratée ne doit jamais faire échouer la commande. */
  cardLook(userId: string): Promise<CardLook>;
}

export function createRlRankServices(deps: RlRankServiceDeps): RlRankServices {
  const prime = deps.token ? deps.prime ?? new PrimeHttpClient(deps.token) : null;
  const players = prime
    ? new RlPlayerData({
      prime,
      now: deps.now,
      sleep: deps.sleep,
      onStatError: (accountId, stat, error) =>
        deps.log('warning', 'Stat RL indisponible', `${stat} pour ${accountId} : ${describePrimeError(error, deps.token)}`),
    })
    : null;
  const shared = { token: deps.token, players, links: deps.links, config: deps.config, log: deps.log, now: deps.now };
  return {
    enabled: players !== null,
    ranks: new RlRanksService({ ...shared, prime, roles: deps.roles, observeRanks: deps.observeRanks }),
    podium: new RlPodiumService({
      ...shared, podiums: deps.podiums, rewards: deps.rewards, discord: deps.discord, images: deps.images, mint: deps.mint,
    }),
    images: deps.images,
    discord: deps.discord,
    cardLook: (userId) => (deps.cardLook ? deps.cardLook(userId).catch(() => DEFAULT_CARD_LOOK) : Promise.resolve(DEFAULT_CARD_LOOK)),
  };
}
