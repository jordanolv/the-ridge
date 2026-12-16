import { LogService } from '../../../shared/logs/logs.service';
import { LOG_FEATURE } from '../rocket-league.constants';
import { RlLogger } from '../rocket-league.types';
import { RlConfigRepository } from '../repositories/rl-config.repository';
import { RlShopSnapshotRepository } from '../repositories/rl-shop-snapshot.repository';
import { RlTestTournamentRepository } from '../repositories/rl-test-tournament.repository';
import { RlTournamentRepository } from '../repositories/rl-tournament.repository';
import { primeToken } from './prime.client';
import { RlDiscord } from './rl-discord.gateway';
import { RlServices, createRlServices } from './rl.services';

const log: RlLogger = (level, title, message) =>
  LogService[level](message, { feature: LOG_FEATURE, title }).catch(() => {});

let services: RlServices | null = null;

export function rlServices(): RlServices {
  services ??= createRlServices({
    token: primeToken(),
    config: RlConfigRepository,
    tournaments: RlTournamentRepository,
    testTournaments: RlTestTournamentRepository,
    snapshots: RlShopSnapshotRepository,
    discord: RlDiscord,
    log,
    now: () => new Date(),
  });
  return services;
}
