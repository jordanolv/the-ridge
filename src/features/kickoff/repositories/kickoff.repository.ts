import { withLegacyDefaults, type KickoffEntrant, type PlayedGame } from '../bracket/bracket';
import type {
  KickoffEditionRecord,
  KickoffEditionStore,
  KickoffPlayerStore,
  KickoffSettingsStore,
  KickoffViewerStore,
  NewKickoffEdition,
} from '../kickoff.ports';
import { DEFAULT_CHANNEL_SETTINGS, DEFAULT_FORMAT, DEFAULT_REWARDS, editionFormatConfig, legacyFormatConfig, withCarDefaults, withChannelDefaults, withFormatDefaults } from '../kickoff.rules';
import type { KickoffAdminSettings, KickoffEditionStatus, KickoffPlayerProfile } from '../kickoff.types';
import KickoffEditionModel, { type KickoffEditionDoc } from '../models/kickoff-edition.model';
import KickoffGameModel from '../models/kickoff-game.model';
import KickoffPlayerModel from '../models/kickoff-player.model';
import KickoffSettingsModel from '../models/kickoff-settings.model';
import KickoffViewerModel from '../models/kickoff-viewer.model';

const ACTIVE_STATUSES: KickoffEditionStatus[] = ['registration', 'running', 'awards'];
const SETTINGS_KEY = 'kickoff';

type EditionLean = KickoffEditionDoc & { _id: { toString(): string } };

const withEntrantCar = (entrant: KickoffEntrant): KickoffEntrant => ({ ...entrant, car: withCarDefaults(entrant.car) });

function toRecord(doc: EditionLean): KickoffEditionRecord {
  return {
    id: doc._id.toString(),
    number: doc.number,
    status: doc.status,
    startsAt: new Date(doc.startsAt),
    format: doc.format ?? 'single',
    config: doc.config ? editionFormatConfig(doc.config) : legacyFormatConfig({ bracketSize: doc.bracketSize, roundHour: doc.roundHour }),
    rewards: doc.rewards,
    registrations: (doc.registrations ?? []).map(withEntrantCar),
    entrants: (doc.entrants ?? []).map(withEntrantCar),
    matches: (doc.matches ?? []).map(withLegacyDefaults),
    rounds: (doc.rounds ?? []).map(round => ({ ...round, resolvesAt: new Date(round.resolvesAt) })),
    awardsAt: doc.awardsAt ? new Date(doc.awardsAt) : null,
    rewardsPaidAt: doc.rewardsPaidAt ? new Date(doc.rewardsPaidAt) : null,
    finishedAt: doc.finishedAt ? new Date(doc.finishedAt) : null,
    createdAt: new Date(doc.createdAt),
    engineVersion: doc.engineVersion,
    revision: doc.revision ?? 0,
  };
}

const lean = <T>(query: { lean(): T }) => query.lean() as unknown as Promise<EditionLean | null>;

export const KickoffEditionRepository: KickoffEditionStore = {
  async active() {
    const doc = await lean(KickoffEditionModel.findOne({ status: { $in: ACTIVE_STATUSES } }).sort({ number: -1 }));
    return doc ? toRecord(doc) : null;
  },

  async byId(id) {
    if (!/^[a-f0-9]{24}$/i.test(id)) return null;
    const doc = await lean(KickoffEditionModel.findById(id));
    return doc ? toRecord(doc) : null;
  },

  async finished(limit) {
    const docs = (await KickoffEditionModel.find({ status: 'finished' }).sort({ number: -1 }).limit(limit).lean()) as unknown as EditionLean[];
    return docs.map(toRecord);
  },

  async latest() {
    const doc = await lean(KickoffEditionModel.findOne().sort({ number: -1 }));
    return doc ? toRecord(doc) : null;
  },

  async launchedAfter(since) {
    const docs = (await KickoffEditionModel.find({ status: { $ne: 'cancelled' }, createdAt: { $gt: since } }).sort({ number: -1 }).lean()) as unknown as EditionLean[];
    return docs.map(toRecord);
  },

  async create(edition: NewKickoffEdition) {
    const last = await lean(KickoffEditionModel.findOne().sort({ number: -1 }).select({ number: 1 }));
    const created = await KickoffEditionModel.create({ ...edition, number: (last?.number ?? 0) + 1, revision: 0 });
    return toRecord(created.toObject() as unknown as EditionLean);
  },

  async save(edition) {
    const { id, revision, number: _number, createdAt: _createdAt, ...fields } = edition;
    const result = await KickoffEditionModel.updateOne({ _id: id, revision }, { $set: fields, $inc: { revision: 1 } });
    return result.matchedCount === 1;
  },

  async addRegistration(editionId, entrant: KickoffEntrant, capacity) {
    const result = await KickoffEditionModel.updateOne(
      { _id: editionId, status: 'registration', 'registrations.id': { $ne: entrant.id }, [`registrations.${capacity - 1}`]: { $exists: false } },
      { $push: { registrations: entrant }, $inc: { revision: 1 } },
    );
    return result.matchedCount === 1;
  },

  async updateRegistration(editionId, entrant: KickoffEntrant) {
    const result = await KickoffEditionModel.updateOne(
      { _id: editionId, status: 'registration', 'registrations.id': entrant.id },
      { $set: { 'registrations.$': entrant }, $inc: { revision: 1 } },
    );
    return result.matchedCount === 1;
  },

  async removeRegistration(editionId, userId) {
    const result = await KickoffEditionModel.updateOne(
      { _id: editionId, status: 'registration' },
      { $pull: { registrations: { id: userId } }, $inc: { revision: 1 } },
    );
    return result.matchedCount === 1;
  },

  async saveGames(editionId, games: readonly PlayedGame[]) {
    if (games.length === 0) return;
    await KickoffGameModel.bulkWrite(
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
    const docs = await KickoffGameModel.find({ editionId, matchId }).sort({ index: 1 }).lean();
    return docs.map(doc => doc.replay);
  },

  async gameStats(editionId) {
    const docs = await KickoffGameModel.find({ editionId }).select({ matchId: 1, index: 1, 'replay.stats': 1 }).lean();
    return docs.map(doc => ({ matchId: doc.matchId, index: doc.index, stats: doc.replay.stats }));
  },
};

export const KickoffPlayerRepository: KickoffPlayerStore = {
  async get(userId) {
    const doc = await KickoffPlayerModel.findOne({ userId }).lean();
    if (!doc) return null;
    return { name: doc.name, stats: doc.stats, car: withCarDefaults(doc.car), updatedAt: new Date(doc.updatedAt).toISOString() };
  },

  async save(userId, profile: KickoffPlayerProfile) {
    await KickoffPlayerModel.updateOne({ userId }, { $set: { name: profile.name, stats: profile.stats, car: profile.car } }, { upsert: true });
  },
};

export const KickoffViewerRepository: KickoffViewerStore = {
  async get(userId) {
    const doc = await KickoffViewerModel.findOne({ userId }).lean();
    return { antiSpoiler: doc?.antiSpoiler ?? true, revealed: new Set(doc?.revealed ?? []) };
  },

  async setAntiSpoiler(userId, enabled) {
    await KickoffViewerModel.updateOne({ userId }, { $set: { antiSpoiler: enabled } }, { upsert: true });
  },

  async reveal(userId, keys) {
    if (keys.length === 0) return;
    await KickoffViewerModel.updateOne({ userId }, { $addToSet: { revealed: { $each: [...keys] } } }, { upsert: true });
  },
};

export function defaultKickoffSettings(now: Date): KickoffAdminSettings {
  const inThreeDays = new Date(now.getTime() + 3 * 24 * 3600_000);
  inThreeDays.setUTCMinutes(0, 0, 0);
  return {
    announceChannelId: null,
    channel: DEFAULT_CHANNEL_SETTINGS,
    recurrence: { enabled: false, registrationDays: 3 },
    defaults: { startsAt: inThreeDays.toISOString(), ...DEFAULT_FORMAT, rewards: DEFAULT_REWARDS },
  };
}

export function kickoffSettingsRepository(now: () => Date): KickoffSettingsStore {
  return {
    async get() {
      const fallback = defaultKickoffSettings(now());
      const doc = await KickoffSettingsModel.findOne({ key: SETTINGS_KEY }).lean();
      return {
        announceChannelId: doc?.announceChannelId ?? null,
        channel: withChannelDefaults(doc?.channel),
        recurrence: doc?.recurrence ?? fallback.recurrence,
        defaults: doc?.defaults ? { startsAt: doc.defaults.startsAt, rewards: doc.defaults.rewards, ...withFormatDefaults(doc.defaults) } : fallback.defaults,
      };
    },

    async save(settings) {
      await KickoffSettingsModel.updateOne({ key: SETTINGS_KEY }, { $set: settings }, { upsert: true });
    },
  };
}
