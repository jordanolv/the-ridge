import type {
  ArenaChannelPatch,
  ArenaChannelRecord,
  ArenaChannelStore,
  ArenaEditionDeletion,
  ArenaEditionRecord,
  ArenaEditionStore,
  ArenaLaunchLedger,
  ArenaProfileStore,
  ArenaReplayPost,
  ArenaSettingsStore,
  ArenaViewerState,
  ArenaViewerStore,
  NewArenaEdition,
  PlayedGame,
} from '../arena.ports';
import { defaultArenaSettings } from '../arena-settings';
import type { ArenaAdminSettings, ArenaGame, ArenaProfileRecord } from '../arena.types';
import type { ArenaDiscipline, ArenaEntrant } from '../discipline';

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryEditionStore<Settings = unknown, Profile = unknown> implements ArenaEditionStore<Settings, Profile>, ArenaLaunchLedger {
  readonly editions: ArenaEditionRecord<Settings, Profile>[] = [];
  readonly replays = new Map<string, ArenaGame[]>();
  readonly deletedAt = new Map<string, Date>();

  constructor(private readonly idPrefix = 'edition') {}

  private get listed() {
    return this.editions.filter(edition => !this.deletedAt.has(edition.id));
  }

  async active() {
    const found = this.listed.find(edition => ['registration', 'running', 'awards'].includes(edition.status));
    return found ? clone(found) : null;
  }

  async byId(id: string) {
    const found = this.listed.find(edition => edition.id === id);
    return found ? clone(found) : null;
  }

  async finished(limit: number) {
    return clone(this.listed.filter(edition => edition.status === 'finished').reverse().slice(0, limit));
  }

  async closed(limit: number) {
    return clone(this.listed.filter(edition => edition.status === 'finished' || edition.status === 'cancelled').reverse().slice(0, limit));
  }

  async latest() {
    const last = this.listed[this.listed.length - 1];
    return last ? clone(last) : null;
  }

  async lastLaunchedAt() {
    const last = this.editions[this.editions.length - 1];
    return last ? new Date(last.createdAt) : null;
  }

  async markDeleted(id: string, at: Date): Promise<ArenaEditionDeletion> {
    if (this.deletedAt.has(id)) return 'already-deleted';
    const edition = this.editions.find(candidate => candidate.id === id);
    if (!edition || (edition.status !== 'finished' && edition.status !== 'cancelled')) return 'refused';
    this.deletedAt.set(id, new Date(at));
    return 'deleted';
  }

  async deletedAmong(ids: readonly string[]) {
    return this.editions
      .filter(edition => ids.includes(edition.id) && this.deletedAt.has(edition.id))
      .map(edition => ({ id: edition.id, number: edition.number, deletedAt: new Date(this.deletedAt.get(edition.id)!) }))
      .sort((left, right) => right.number - left.number);
  }

  async rewardedLaunchesAfter(since: Date) {
    return this.editions.filter(edition => edition.status !== 'cancelled' && edition.createdAt > since).map(edition => ({ createdAt: edition.createdAt, rewards: clone(edition.rewards) }));
  }

  async create(edition: NewArenaEdition<Settings, Profile>) {
    const number = this.editions.length + 1;
    const record: ArenaEditionRecord<Settings, Profile> = { ...clone(edition), id: `${this.idPrefix}-${number}`, number, revision: 0 };
    this.editions.push(record);
    return clone(record);
  }

  async save(edition: ArenaEditionRecord<Settings, Profile>) {
    const index = this.editions.findIndex(candidate => candidate.id === edition.id);
    if (index < 0 || this.editions[index].revision !== edition.revision) return false;
    this.editions[index] = { ...clone(edition), revision: edition.revision + 1 };
    return true;
  }

  async addRegistration(editionId: string, entrant: ArenaEntrant<Profile>, capacity: number) {
    return this.mutateRegistrations(editionId, registrations =>
      registrations.some(existing => existing.id === entrant.id) || registrations.length >= capacity ? null : [...registrations, clone(entrant)],
    );
  }

  async updateRegistration(editionId: string, entrant: ArenaEntrant<Profile>) {
    return this.mutateRegistrations(editionId, registrations =>
      registrations.some(existing => existing.id === entrant.id) ? registrations.map(existing => (existing.id === entrant.id ? clone(entrant) : existing)) : null,
    );
  }

  async removeRegistration(editionId: string, userId: string) {
    return this.mutateRegistrations(editionId, registrations => registrations.filter(existing => existing.id !== userId));
  }

  private mutateRegistrations(editionId: string, change: (registrations: ArenaEntrant<Profile>[]) => ArenaEntrant<Profile>[] | null): boolean {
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

export function combinedLedger(stores: readonly ArenaLaunchLedger[]): ArenaLaunchLedger {
  return {
    async rewardedLaunchesAfter(since) {
      return (await Promise.all(stores.map(store => store.rewardedLaunchesAfter(since)))).flat();
    },
  };
}

export class MemoryProfileStore<Profile = unknown> implements ArenaProfileStore<Profile> {
  readonly profiles = new Map<string, ArenaProfileRecord<Profile>>();
  async get(userId: string) {
    const found = this.profiles.get(userId);
    return found ? clone(found) : null;
  }
  async save(userId: string, record: ArenaProfileRecord<Profile>) {
    this.profiles.set(userId, clone(record));
  }
}

export class MemoryViewerStore implements ArenaViewerStore {
  readonly states = new Map<string, { antiSpoiler: boolean; revealed: Set<string> }>();
  async get(userId: string): Promise<ArenaViewerState> {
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
  async conceal(userId: string, keys: readonly string[] | 'all') {
    const state = this.states.get(userId);
    if (!state) return;
    if (keys === 'all') state.revealed.clear();
    else for (const key of keys) state.revealed.delete(key);
  }
}

export function defaultSettings<Settings>(discipline: ArenaDiscipline<unknown, Settings>): ArenaAdminSettings<Settings> {
  const fallback = defaultArenaSettings(discipline, new Date('2026-12-23T20:00:00.000Z'));
  return { ...fallback, recurrence: { enabled: false, registrationDays: 2 }, defaults: { ...fallback.defaults, startsAt: '2026-12-26T20:00:00.000Z' } };
}

export class MemorySettingsStore<Settings = unknown> implements ArenaSettingsStore<Settings> {
  constructor(public settings: ArenaAdminSettings<Settings>) {}
  async get() {
    return clone(this.settings);
  }
  async save(settings: ArenaAdminSettings<Settings>) {
    this.settings = clone(settings);
  }
}

export class MemoryChannelStore implements ArenaChannelStore {
  readonly records = new Map<string, ArenaChannelRecord>();

  async byEdition(editionId: string) {
    const found = this.records.get(editionId);
    return found ? clone(found) : null;
  }
  async create(record: ArenaChannelRecord) {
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
  async update(editionId: string, patch: ArenaChannelPatch) {
    const record = this.records.get(editionId);
    if (record) this.records.set(editionId, { ...record, ...clone(patch) });
  }
  async addReplays(editionId: string, posts: readonly ArenaReplayPost[]) {
    const record = this.records.get(editionId);
    if (!record || record.replays.some(candidate => posts.some(post => post.matchId === candidate.matchId))) return false;
    record.replays.push(...posts.map(clone));
    return true;
  }
  async markRevealed(editionId: string, matchId: string, at: Date) {
    const post = this.records.get(editionId)?.replays.find(candidate => candidate.matchId === matchId && !candidate.revealedAt);
    if (post) post.revealedAt = new Date(at);
  }
  async maintained() {
    return [...this.records.values()]
      .filter(record => !record.deletedAt && (!record.archivedAt || record.purge || (record.mode === 'dedicated' && (!record.lostAt || record.layout === 'category'))))
      .map(clone);
  }
  async purging() {
    return [...this.records.values()].filter(record => record.purge && !record.deletedAt).map(record => record.editionId);
  }
}
