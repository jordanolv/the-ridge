import type { CardLook } from '../../../shared/visual-identity/card-look';
import {
  PrimeApi,
  RlConfigStore,
  RlDiscordGateway,
  RlLogger,
  RlShopSnapshotStore,
  RlTestTournamentStore,
  RlTournamentStore,
  ShopRenderer,
} from '../rocket-league.types';
import { PrimeHttpClient } from './prime.client';
import { RlTournamentService } from './rl-tournament.service';
import { RlAnnouncementExpiryService } from './rl-announcement-expiry.service';
import { RlScheduleService } from './rl-schedule.service';
import { ShopImages } from './rl-shop.images';
import { TakumiShopRenderer } from './rl-shop.renderer';
import { RlShopService } from './rl-shop.service';
import { RlTournamentTestService } from './rl-test.service';

export interface RlServiceDeps {
  token: string | null;
  prime?: PrimeApi;
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  testTournaments: RlTestTournamentStore;
  snapshots: RlShopSnapshotStore;
  renderer?: ShopRenderer;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
  cardLook?: (userId: string) => Promise<CardLook>;
}

export interface RlServices {
  enabled: boolean;
  log: RlLogger;
  schedule: RlScheduleService;
  tournaments: RlTournamentService;
  announcementExpiry: RlAnnouncementExpiryService;
  shop: RlShopService;
  tests: RlTournamentTestService;
}

export function createRlServices(deps: RlServiceDeps): RlServices {
  const prime = deps.token ? deps.prime ?? new PrimeHttpClient(deps.token) : null;
  const images = new ShopImages(prime);
  const shared = { config: deps.config, log: deps.log, now: deps.now };
  return {
    enabled: prime !== null,
    log: deps.log,
    schedule: new RlScheduleService({ ...shared, prime, token: deps.token, tournaments: deps.tournaments }),
    tournaments: new RlTournamentService({
      ...shared,
      enabled: prime !== null,
      tournaments: deps.tournaments,
      testTournaments: deps.testTournaments,
      discord: deps.discord,
    }),
    announcementExpiry: new RlAnnouncementExpiryService({
      enabled: prime !== null,
      config: deps.config,
      tournaments: deps.tournaments,
      discord: deps.discord,
      log: deps.log,
      now: deps.now,
    }),
    shop: new RlShopService({
      ...shared,
      prime,
      token: deps.token,
      snapshots: deps.snapshots,
      renderer: deps.renderer ?? new TakumiShopRenderer(images),
      images,
      discord: deps.discord,
      cardLook: deps.cardLook,
    }),
    tests: new RlTournamentTestService({
      config: deps.config,
      tournaments: deps.tournaments,
      testTournaments: deps.testTournaments,
      discord: deps.discord,
      now: deps.now,
    }),
  };
}
