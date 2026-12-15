import { LogService } from '../../../shared/logs/logs.service';
import { ChallengeLogger } from '../challenge.types';
import { LOG_FEATURE } from '../challenge.constants';
import { ChallengeRepository } from '../repositories/challenge.repository';
import { ChallengeProofRepository } from '../repositories/challenge-proof.repository';
import { ChallengeDiscord } from './challenge-discord.gateway';
import { ChallengeUserWallet } from './challenge-wallet';
import { ChallengeServices, createChallengeServices } from './challenge.services';

const log: ChallengeLogger = (level, title, message) =>
  LogService[level](message, { feature: LOG_FEATURE, title }).catch(() => {});

let services: ChallengeServices | null = null;

export function challengeServices(): ChallengeServices {
  services ??= createChallengeServices({
    challenges: ChallengeRepository,
    proofs: ChallengeProofRepository,
    discord: ChallengeDiscord,
    wallet: ChallengeUserWallet,
    log,
    now: () => new Date(),
  });
  return services;
}
