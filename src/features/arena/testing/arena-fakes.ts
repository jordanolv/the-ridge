import type { ArenaAnnouncement, ArenaAnnouncer, ArenaAward, ArenaEditionRecord, ArenaLaunchLedger, ArenaPrizeGranter } from '../arena.ports';
import { DEFAULT_REWARDS } from '../arena.rules';
import type { ArenaChannelCleanup, ArenaLaunchInput, ArenaRewards } from '../arena.types';
import type { ArenaDiscipline } from '../discipline';
import { legacyStructure } from '../legacy';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import type { KickoffGameSeconds, KickoffProfile, KickoffSettings } from '../modules/rocket-league/rocket-league.types';
import { ArenaLifecycleService } from '../services/arena-lifecycle.service';
import { ArenaPlayerService } from '../services/arena-player.service';
import { defaultSettings, MemoryChannelStore, MemoryEditionStore, MemoryProfileStore, MemorySettingsStore, MemoryViewerStore } from './arena-memory-stores';

export { combinedLedger, defaultSettings, MemoryChannelStore, MemoryEditionStore, MemoryProfileStore, MemorySettingsStore, MemoryViewerStore } from './arena-memory-stores';

export class RecordingAnnouncer implements ArenaAnnouncer {
  readonly calls: { kind: ArenaAnnouncement; editionId: string; status: string }[] = [];
  async announce(kind: ArenaAnnouncement, edition: ArenaEditionRecord) {
    this.calls.push({ kind, editionId: edition.id, status: edition.status });
  }
}

export class RecordingChannelCleanup {
  readonly requested: string[] = [];
  readonly purged: string[] = [];
  async requestPurge(editionId: string) {
    this.requested.push(editionId);
  }
  async purge(editionId: string): Promise<ArenaChannelCleanup> {
    this.purged.push(editionId);
    return { status: 'none', reason: null, keptCategory: false };
  }
}

export class RecordingPrizes implements ArenaPrizeGranter {
  readonly awards: ArenaAward[] = [];
  failNext = false;
  async grant(award: ArenaAward) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('versement refusé');
    }
    this.awards.push(award);
  }
}

export interface HarnessOptions<Profile, Settings> {
  discipline: ArenaDiscipline<Profile, Settings>;
  start?: Date;
  idPrefix?: string;
  launches?: (own: ArenaLaunchLedger) => ArenaLaunchLedger;
  viewers?: MemoryViewerStore;
}

export function disciplineHarness<Profile, Settings>({ discipline, start = new Date('2026-12-24T10:00:00Z'), idPrefix, launches, viewers = new MemoryViewerStore() }: HarnessOptions<Profile, Settings>) {
  let now = start;
  const editions = new MemoryEditionStore<Settings, Profile>(idPrefix);
  const profiles = new MemoryProfileStore<Profile>();
  const settings = new MemorySettingsStore<Settings>(defaultSettings(discipline));
  const channels = new MemoryChannelStore();
  const announcer = new RecordingAnnouncer();
  const channelCleanup = new RecordingChannelCleanup();
  const prizes = new RecordingPrizes();
  const errors: string[] = [];
  const clock = () => now;
  return {
    discipline,
    editions,
    profiles,
    viewers,
    settings,
    channels,
    channelCleanup,
    announcer,
    prizes,
    errors,
    setNow: (date: Date) => {
      now = date;
    },
    lifecycle: new ArenaLifecycleService<Profile, Settings>({
      discipline,
      editions,
      launches: launches ? launches(editions) : editions,
      settings,
      prizes: [prizes],
      announcer,
      now: clock,
      onError: message => void errors.push(message),
    }),
    player: new ArenaPlayerService<Profile, Settings>({ discipline, editions, profiles, viewers, now: clock }),
  };
}

export function arenaHarness(start = new Date('2026-12-24T10:00:00Z')) {
  return disciplineHarness<KickoffProfile, KickoffSettings>({ discipline: rocketLeague, start });
}

export interface KickoffLaunch {
  startsAt: string;
  bracketSize?: 8 | 16 | 32;
  swissBestOf?: 3 | 5;
  bracketBestOf?: 3 | 5;
  grandFinalReset?: boolean;
  matchHours?: number[];
  gameSeconds?: KickoffGameSeconds;
  rewards?: ArenaRewards;
}

export function kickoffLaunch({ startsAt, gameSeconds = 150, rewards = DEFAULT_REWARDS, ...config }: KickoffLaunch): ArenaLaunchInput<KickoffSettings> {
  const { size, matchHours, format } = legacyStructure({ format: 'swiss', config: { bracketSize: 16, ...config } });
  return { startsAt, size, fillBots: true, matchHours, format, settings: { gameSeconds }, rewards };
}
