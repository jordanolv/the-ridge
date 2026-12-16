import { PrimeApi, RlConfigStore, RlDiscordGateway, RlLogger, RlShopSnapshotStore, RlTournamentStore, ShopRenderer } from '../rocket-league.types';
import { PrimeHttpClient } from './prime.client';
import { RlReminderService } from './rl-reminder.service';
import { RlScheduleService } from './rl-schedule.service';
import { ShopImages } from './rl-shop.images';
import { TakumiShopRenderer } from './rl-shop.renderer';
import { RlShopService } from './rl-shop.service';

export interface RlServiceDeps {
  token: string | null;
  prime?: PrimeApi;
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  snapshots: RlShopSnapshotStore;
  renderer?: ShopRenderer;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
}

export interface RlServices {
  enabled: boolean;
  schedule: RlScheduleService;
  reminders: RlReminderService;
  shop: RlShopService;
}

export function createRlServices(deps: RlServiceDeps): RlServices {
  const prime = deps.token ? deps.prime ?? new PrimeHttpClient(deps.token) : null;
  const shared = { config: deps.config, log: deps.log, now: deps.now };
  return {
    enabled: prime !== null,
    schedule: new RlScheduleService({ ...shared, prime, token: deps.token, tournaments: deps.tournaments }),
    reminders: new RlReminderService({ ...shared, enabled: prime !== null, tournaments: deps.tournaments, discord: deps.discord }),
    shop: new RlShopService({
      ...shared,
      prime,
      token: deps.token,
      snapshots: deps.snapshots,
      renderer: deps.renderer ?? new TakumiShopRenderer(new ShopImages(prime)),
      discord: deps.discord,
    }),
  };
}
