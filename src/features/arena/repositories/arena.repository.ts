import type { ArenaEditionStore, ArenaLaunchLedger, ArenaSettingsStore, ArenaViewerStore, NewArenaEdition, PlayedGame } from '../arena.ports';
import { withChannelDefaults } from '../arena.rules';
import { defaultArenaSettings, readLaunchDefaults } from '../arena-settings';
import type { ArenaEditionStatus } from '../arena.types';
import type { ArenaDiscipline, ArenaEntrant } from '../discipline';
import { storedIds } from '../disciplines';
import { toEditionRecord, type StoredEdition } from '../legacy';
import ArenaEditionModel from '../models/arena-edition.model';
import ArenaGameModel from '../models/arena-game.model';
import ArenaSettingsModel from '../models/arena-settings.model';
import ArenaViewerModel from '../models/arena-viewer.model';

const ACTIVE_STATUSES: ArenaEditionStatus[] = ['registration', 'running', 'awards'];

const storedEntrant = (entrant: ArenaEntrant) => ({ id: entrant.id, name: entrant.name, isBot: entrant.isBot, profile: entrant.profile });

export function arenaEditionRepository<Profile, Settings>(discipline: ArenaDiscipline<Profile, Settings>): ArenaEditionStore<Settings, Profile> {
  const scope = { discipline: { $in: storedIds(discipline) } };
  const toRecord = (doc: StoredEdition) => toEditionRecord(doc, discipline);
  const one = async (query: { lean(): unknown }) => {
    const doc = (await query.lean()) as StoredEdition | null;
    return doc ? toRecord(doc) : null;
  };
  const many = async (query: { lean(): unknown }) => ((await query.lean()) as StoredEdition[]).map(toRecord);

  return {
    active: () => one(ArenaEditionModel.findOne({ ...scope, status: { $in: ACTIVE_STATUSES } }).sort({ number: -1 })),

    async byId(id) {
      if (!/^[a-f0-9]{24}$/i.test(id)) return null;
      return one(ArenaEditionModel.findOne({ ...scope, _id: id }));
    },

    finished: limit => many(ArenaEditionModel.find({ ...scope, status: 'finished' }).sort({ number: -1 }).limit(limit)),

    latest: () => one(ArenaEditionModel.findOne(scope).sort({ number: -1 })),

    async create(edition: NewArenaEdition<Settings, Profile>) {
      const last = (await ArenaEditionModel.findOne(scope).sort({ number: -1 }).select({ number: 1 }).lean()) as { number: number } | null;
      const { format, registrations, entrants, ...fields } = edition;
      const created = await ArenaEditionModel.create({
        ...fields,
        discipline: discipline.id,
        formatConfig: format,
        registrations: registrations.map(storedEntrant),
        entrants: entrants.map(storedEntrant),
        number: (last?.number ?? 0) + 1,
        revision: 0,
      });
      return toRecord(created.toObject() as unknown as StoredEdition);
    },

    async save(edition) {
      const { id, revision, number: _number, createdAt: _createdAt, format, registrations, entrants, ...fields } = edition;
      const result = await ArenaEditionModel.updateOne(
        { _id: id, revision },
        { $set: { ...fields, formatConfig: format, registrations: registrations.map(storedEntrant), entrants: entrants.map(storedEntrant) }, $inc: { revision: 1 } },
      );
      return result.matchedCount === 1;
    },

    async addRegistration(editionId, entrant, capacity) {
      const result = await ArenaEditionModel.updateOne(
        { _id: editionId, status: 'registration', 'registrations.id': { $ne: entrant.id }, [`registrations.${capacity - 1}`]: { $exists: false } },
        { $push: { registrations: storedEntrant(entrant) }, $inc: { revision: 1 } },
      );
      return result.matchedCount === 1;
    },

    async updateRegistration(editionId, entrant) {
      const result = await ArenaEditionModel.updateOne(
        { _id: editionId, status: 'registration', 'registrations.id': entrant.id },
        { $set: { 'registrations.$': storedEntrant(entrant) }, $inc: { revision: 1 } },
      );
      return result.matchedCount === 1;
    },

    async removeRegistration(editionId, userId) {
      const result = await ArenaEditionModel.updateOne({ _id: editionId, status: 'registration' }, { $pull: { registrations: { id: userId } }, $inc: { revision: 1 } });
      return result.matchedCount === 1;
    },

    async saveGames(editionId, games: readonly PlayedGame[]) {
      if (games.length === 0) return;
      await ArenaGameModel.bulkWrite(
        games.map(({ matchId, replay }) => ({
          updateOne: {
            filter: { editionId, matchId, index: replay.index },
            update: { $set: { replay } },
            upsert: true,
          },
        })),
      );
    },

    async games(editionId, matchId) {
      const docs = await ArenaGameModel.find({ editionId, matchId }).sort({ index: 1 }).lean();
      return docs.map(doc => doc.replay);
    },

    async gameStats(editionId) {
      const docs = await ArenaGameModel.find({ editionId }).select({ matchId: 1, index: 1, 'replay.stats': 1 }).lean();
      return docs.map(doc => ({ matchId: doc.matchId, index: doc.index, stats: doc.replay.stats }));
    },
  };
}

export const ArenaLaunchRepository: ArenaLaunchLedger = {
  async rewardedLaunchesAfter(since) {
    const docs = await ArenaEditionModel.find({ status: { $ne: 'cancelled' }, createdAt: { $gt: since } })
      .select({ createdAt: 1, rewards: 1 })
      .lean();
    return docs.map(doc => ({ createdAt: new Date(doc.createdAt), rewards: doc.rewards }));
  },
};

export const ArenaViewerRepository: ArenaViewerStore = {
  async get(userId) {
    const doc = await ArenaViewerModel.findOne({ userId }).lean();
    return { antiSpoiler: doc?.antiSpoiler ?? true, revealed: new Set(doc?.revealed ?? []) };
  },

  async setAntiSpoiler(userId, enabled) {
    await ArenaViewerModel.updateOne({ userId }, { $set: { antiSpoiler: enabled } }, { upsert: true });
  },

  async reveal(userId, keys) {
    if (keys.length === 0) return;
    await ArenaViewerModel.updateOne({ userId }, { $addToSet: { revealed: { $each: [...keys] } } }, { upsert: true });
  },
};

export function arenaSettingsRepository<Settings>(discipline: ArenaDiscipline<unknown, Settings>, now: () => Date): ArenaSettingsStore<Settings> {
  const keys = [discipline.id, ...discipline.aliases];
  const find = async () => {
    const docs = await ArenaSettingsModel.find({ key: { $in: keys } }).lean();
    return docs.sort((left, right) => keys.indexOf(left.key) - keys.indexOf(right.key))[0] ?? null;
  };
  return {
    async get() {
      const fallback = defaultArenaSettings(discipline, now());
      const doc = await find();
      return {
        announceChannelId: doc?.announceChannelId ?? null,
        channel: withChannelDefaults(doc?.channel),
        recurrence: doc?.recurrence ?? fallback.recurrence,
        defaults: readLaunchDefaults(doc?.defaults, discipline, fallback.defaults),
      };
    },

    async save(settings) {
      const doc = await find();
      await ArenaSettingsModel.updateOne({ key: doc?.key ?? discipline.id }, { $set: settings }, { upsert: true });
    },
  };
}
