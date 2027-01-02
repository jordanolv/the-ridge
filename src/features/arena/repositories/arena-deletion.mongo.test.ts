import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { EDITIONS_COLLECTION } from '../migrations/arena-collections.migration';
import ArenaChannelModel from '../models/arena-channel.model';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import fixtures from '../testing/fixtures/legacy-editions.json';
import { kickoffLaunch } from '../testing/arena-fakes';
import { ArenaChannelRepository } from './arena-channel.repository';
import { arenaEditionRepository } from './arena.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const DATES = ['startsAt', 'awardsAt', 'rewardsPaidAt', 'finishedAt', 'createdAt'];
const idOf = (number: number) => String(fixtures.find(fixture => fixture.doc.number === number)!.doc._id);

function storedDocument(doc: Record<string, unknown>) {
  const stored: Record<string, unknown> = { ...doc, _id: new mongoose.Types.ObjectId(String(doc._id)), discipline: 'rocket-league' };
  for (const field of DATES) if (typeof stored[field] === 'string') stored[field] = new Date(stored[field] as string);
  return stored;
}

describe('suppression logique des éditions sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const editions = () => mongoose.connection.db!.collection(EDITIONS_COLLECTION);
  const repository = arenaEditionRepository(rocketLeague);
  const at = new Date('2026-12-26T21:00:00Z');

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-arena-deletion-${process.pid}`, autoIndex: false });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await editions().drop().catch(() => undefined);
    await ArenaChannelModel.deleteMany({});
    await editions().insertMany(fixtures.map(fixture => storedDocument(fixture.doc as Record<string, unknown>)));
  });

  test('une édition terminée sort des lectures, garde ses données, et seule une édition close se supprime', async () => {
    assert.equal(await repository.markDeleted(idOf(4), at), 'refused');
    assert.equal(await repository.markDeleted('pas-un-id', at), 'refused');
    assert.equal(await repository.markDeleted(idOf(1), at), 'deleted');
    assert.equal(await repository.markDeleted(idOf(1), at), 'already-deleted');

    assert.equal(await repository.byId(idOf(1)), null);
    assert.deepEqual((await repository.finished(10)).map(edition => edition.number), [2]);
    assert.deepEqual((await repository.closed(10)).map(edition => edition.number), [2]);
    assert.deepEqual(await repository.deletedAmong([idOf(1), idOf(2), 'pas-un-id']), [{ id: idOf(1), number: 1, deletedAt: at }]);

    const stored = await editions().findOne({ _id: new mongoose.Types.ObjectId(idOf(1)) });
    assert.equal(stored!.status, 'finished');
    assert.ok((stored!.matches as unknown[]).length > 0);
    assert.ok(stored!.rewardsPaidAt);
  });

  test('le numéro d’une édition supprimée n’est jamais réutilisé et la récurrence garde son dernier lancement', async () => {
    await editions().updateOne({ _id: new mongoose.Types.ObjectId(idOf(5)) }, { $set: { status: 'cancelled' } });
    const lastLaunch = await repository.lastLaunchedAt();
    assert.equal(await repository.markDeleted(idOf(5), at), 'deleted');
    assert.equal((await repository.latest())!.number, 4);
    assert.deepEqual(await repository.lastLaunchedAt(), lastLaunch);

    const input = kickoffLaunch({ startsAt: '2026-12-30T19:00:00.000Z', bracketSize: 8 });
    const created = await repository.create({
      discipline: rocketLeague.id,
      status: 'registration',
      startsAt: new Date(input.startsAt),
      size: input.size,
      fillBots: false,
      matchHours: input.matchHours,
      format: input.format,
      settings: input.settings,
      rewards: input.rewards,
      registrations: [],
      entrants: [],
      matches: [],
      rounds: [],
      awardsAt: null,
      rewardsPaidAt: null,
      finishedAt: null,
      createdAt: at,
      engineVersion: rocketLeague.version,
    });
    assert.equal(created.number, 6);
    assert.equal((await repository.byId(created.id))?.fillBots, false);
  });

  test('un salon dont la suppression est en attente reste suivi par le cron, même archivé', async () => {
    await ArenaChannelModel.create({
      editionId: idOf(1),
      mode: 'dedicated',
      layout: 'channel',
      channelId: '111',
      archivedAt: at,
      lostAt: at,
      purge: { requestedAt: at, keep: ['222'] },
      createdAt: at,
    });
    const [record] = await ArenaChannelRepository.maintained();
    assert.equal(record.editionId, idOf(1));
    assert.deepEqual(record.purge, { requestedAt: at, keep: ['222'] });
    assert.deepEqual(await ArenaChannelRepository.purging(), [idOf(1)]);
    await ArenaChannelRepository.update(idOf(1), { deletedAt: at });
    assert.deepEqual(await ArenaChannelRepository.maintained(), []);
    assert.deepEqual(await ArenaChannelRepository.purging(), []);
  });
});
