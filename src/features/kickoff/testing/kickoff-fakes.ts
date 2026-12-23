import type { PlayedGame } from '../bracket/bracket';
import type {
  KickoffAnnouncement,
  KickoffAnnouncer,
  KickoffAward,
  KickoffEditionRecord,
  KickoffEditionStore,
  KickoffPlayerStore,
  KickoffPrizeGranter,
  KickoffSettingsStore,
  KickoffViewerState,
  KickoffViewerStore,
  NewKickoffEdition,
} from '../kickoff.ports';
import { DEFAULT_REWARDS } from '../kickoff.rules';
import type { KickoffAdminSettings, KickoffGameReplay, KickoffPlayerProfile } from '../kickoff.types';
import { KickoffLifecycleService } from '../services/kickoff-lifecycle.service';
import { KickoffPlayerService } from '../services/kickoff-player.service';

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryEditionStore implements KickoffEditionStore {
  readonly editions: KickoffEditionRecord[] = [];
  readonly replays = new Map<string, KickoffGameReplay[]>();
  saveGamesCalls = 0;

  async active() {
    const found = this.editions.find(edition => ['registration', 'running', 'awards'].includes(edition.status));
    return found ? clone(found) : null;
  }

  async byId(id: string) {
    const found = this.editions.find(edition => edition.id === id);
    return found ? clone(found) : null;
  }

  async finished(limit: number) {
    return clone(this.editions.filter(edition => edition.status === 'finished').reverse().slice(0, limit));
  }

  async latest() {
    const last = this.editions[this.editions.length - 1];
    return last ? clone(last) : null;
  }

  async create(edition: NewKickoffEdition) {
    const record: KickoffEditionRecord = { ...clone(edition), id: `edition-${this.editions.length + 1}`, number: this.editions.length + 1, revision: 0 };
    this.editions.push(record);
    return clone(record);
  }

  async save(edition: KickoffEditionRecord) {
    const index = this.editions.findIndex(candidate => candidate.id === edition.id);
    if (index < 0 || this.editions[index].revision !== edition.revision) return false;
    this.editions[index] = { ...clone(edition), revision: edition.revision + 1 };
    return true;
  }

  async saveGames(editionId: string, games: readonly PlayedGame[]) {
    this.saveGamesCalls += 1;
    for (const { matchId, replay } of games) {
      const key = `${editionId}:${matchId}`;
      const list = (this.replays.get(key) ?? []).filter(existing => existing.index !== replay.index);
      this.replays.set(key, [...list, clone(replay)].sort((left, right) => left.index - right.index));
    }
  }

  async games(editionId: string, matchId: string) {
    return clone(this.replays.get(`${editionId}:${matchId}`) ?? []);
  }

  async gameStats(editionId: string) {
    return [...this.replays.entries()]
      .filter(([key]) => key.startsWith(`${editionId}:`))
      .flatMap(([key, replays]) => replays.map(replay => ({ matchId: key.slice(editionId.length + 1), index: replay.index, stats: replay.stats })));
  }
}

export class MemoryPlayerStore implements KickoffPlayerStore {
  readonly profiles = new Map<string, KickoffPlayerProfile>();
  async get(userId: string) {
    return this.profiles.get(userId) ?? null;
  }
  async save(userId: string, profile: KickoffPlayerProfile) {
    this.profiles.set(userId, profile);
  }
}

export class MemoryViewerStore implements KickoffViewerStore {
  readonly states = new Map<string, { antiSpoiler: boolean; revealed: Set<string> }>();
  async get(userId: string): Promise<KickoffViewerState> {
    const state = this.states.get(userId);
    return { antiSpoiler: state?.antiSpoiler ?? true, revealed: new Set(state?.revealed ?? []) };
  }
  async setAntiSpoiler(userId: string, enabled: boolean) {
    const state = this.states.get(userId) ?? { antiSpoiler: true, revealed: new Set<string>() };
    this.states.set(userId, { ...state, antiSpoiler: enabled });
  }
  async reveal(userId: string, keys: readonly string[]) {
    const state = this.states.get(userId) ?? { antiSpoiler: true, revealed: new Set<string>() };
    for (const key of keys) state.revealed.add(key);
    this.states.set(userId, state);
  }
}

export const defaultSettings = (): KickoffAdminSettings => ({
  announceChannelId: null,
  recurrence: { enabled: false, registrationDays: 2 },
  defaults: { startsAt: '2026-12-26T20:00:00.000Z', bracketSize: 16, roundHour: 21, rewards: DEFAULT_REWARDS },
});

export class MemorySettingsStore implements KickoffSettingsStore {
  constructor(public settings: KickoffAdminSettings = defaultSettings()) {}
  async get() {
    return clone(this.settings);
  }
  async save(settings: KickoffAdminSettings) {
    this.settings = clone(settings);
  }
}

export class RecordingAnnouncer implements KickoffAnnouncer {
  readonly calls: { kind: KickoffAnnouncement; editionId: string; status: string }[] = [];
  async announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord) {
    this.calls.push({ kind, editionId: edition.id, status: edition.status });
  }
}

export class RecordingPrizes implements KickoffPrizeGranter {
  readonly awards: KickoffAward[] = [];
  failNext = false;
  async grant(award: KickoffAward) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('versement refusé');
    }
    this.awards.push(award);
  }
}

export function kickoffHarness(start = new Date('2026-12-24T10:00:00Z')) {
  let now = start;
  const editions = new MemoryEditionStore();
  const players = new MemoryPlayerStore();
  const viewers = new MemoryViewerStore();
  const settings = new MemorySettingsStore();
  const announcer = new RecordingAnnouncer();
  const prizes = new RecordingPrizes();
  const errors: string[] = [];
  const clock = () => now;
  return {
    editions,
    players,
    viewers,
    settings,
    announcer,
    prizes,
    errors,
    setNow: (date: Date) => {
      now = date;
    },
    lifecycle: new KickoffLifecycleService({ editions, settings, prizes: [prizes], announcer, now: clock, onError: message => void errors.push(message) }),
    player: new KickoffPlayerService({ editions, players, viewers, now: clock }),
  };
}
