import type { KickoffEntrant, PlayedGame } from '../bracket/bracket';
import type {
  KickoffChannelPatch,
  KickoffChannelRecord,
  KickoffChannelStore,
  KickoffEditionRecord,
  KickoffEditionStore,
  KickoffPlayerStore,
  KickoffSettingsStore,
  KickoffViewerState,
  KickoffViewerStore,
  NewKickoffEdition,
} from '../kickoff.ports';
import { DEFAULT_CHANNEL_SETTINGS, DEFAULT_FORMAT, DEFAULT_REWARDS } from '../kickoff.rules';
import type { KickoffAdminSettings, KickoffGameReplay, KickoffPlayerProfile } from '../kickoff.types';

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryEditionStore implements KickoffEditionStore {
  readonly editions: KickoffEditionRecord[] = [];
  readonly replays = new Map<string, KickoffGameReplay[]>();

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

  async launchedAfter(since: Date) {
    return clone(this.editions.filter(edition => edition.status !== 'cancelled' && edition.createdAt > since).reverse());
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

  async addRegistration(editionId: string, entrant: KickoffEntrant, capacity: number) {
    return this.mutateRegistrations(editionId, registrations =>
      registrations.some(existing => existing.id === entrant.id) || registrations.length >= capacity ? null : [...registrations, clone(entrant)],
    );
  }

  async updateRegistration(editionId: string, entrant: KickoffEntrant) {
    return this.mutateRegistrations(editionId, registrations =>
      registrations.some(existing => existing.id === entrant.id) ? registrations.map(existing => (existing.id === entrant.id ? clone(entrant) : existing)) : null,
    );
  }

  async removeRegistration(editionId: string, userId: string) {
    return this.mutateRegistrations(editionId, registrations => registrations.filter(existing => existing.id !== userId));
  }

  private mutateRegistrations(editionId: string, change: (registrations: KickoffEntrant[]) => KickoffEntrant[] | null): boolean {
    const edition = this.editions.find(candidate => candidate.id === editionId);
    if (!edition || edition.status !== 'registration') return false;
    const registrations = change(edition.registrations);
    if (!registrations) return false;
    edition.registrations = registrations;
    edition.revision += 1;
    return true;
  }

  async saveGames(editionId: string, games: readonly PlayedGame[]) {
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
  channel: DEFAULT_CHANNEL_SETTINGS,
  recurrence: { enabled: false, registrationDays: 2 },
  defaults: { startsAt: '2026-12-26T20:00:00.000Z', ...DEFAULT_FORMAT, rewards: DEFAULT_REWARDS },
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

export class MemoryChannelStore implements KickoffChannelStore {
  readonly records = new Map<string, KickoffChannelRecord>();

  async byEdition(editionId: string) {
    const found = this.records.get(editionId);
    return found ? clone(found) : null;
  }
  async create(record: KickoffChannelRecord) {
    if (this.records.has(record.editionId)) return false;
    this.records.set(record.editionId, clone(record));
    return true;
  }
  async claim(editionId: string, key: string) {
    const record = this.records.get(editionId);
    if (!record || record.posted.includes(key)) return false;
    record.posted.push(key);
    return true;
  }
  async release(editionId: string, key: string) {
    const record = this.records.get(editionId);
    if (record) record.posted = record.posted.filter(candidate => candidate !== key);
  }
  async update(editionId: string, patch: KickoffChannelPatch) {
    const record = this.records.get(editionId);
    if (record) this.records.set(editionId, { ...record, ...clone(patch) });
  }
  async maintained() {
    return [...this.records.values()].filter(record => !record.deletedAt && (!record.archivedAt || (record.mode === 'dedicated' && !record.lostAt))).map(clone);
  }
}
