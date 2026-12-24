import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { arenaEditionRepository } from '../repositories/arena.repository';
import fixtures from '../testing/fixtures/legacy-editions.json';
import { DISCIPLINE_NUMBER_INDEX, EDITIONS_COLLECTION, migrateArenaCollections } from './arena-collections.migration';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const DATES = ['startsAt', 'awardsAt', 'rewardsPaidAt', 'finishedAt', 'createdAt'];

function legacyDocument(doc: Record<string, unknown>) {
  const stored: Record<string, unknown> = { ...doc, _id: new mongoose.Types.ObjectId(String(doc._id)) };
  for (const field of DATES) if (typeof stored[field] === 'string') stored[field] = new Date(stored[field] as string);
  return stored;
}

describe('migration des éditions de l’Arène sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const editions = () => mongoose.connection.db!.collection(EDITIONS_COLLECTION);
  const repository = arenaEditionRepository(rocketLeague);
  const snapshot = async () => Promise.all(fixtures.map(fixture => repository.byId(String(fixture.doc._id))));

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-arena-migration-${process.pid}`, autoIndex: false });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await editions().drop().catch(() => undefined);
    await editions().createIndex({ number: 1 }, { unique: true, name: 'number_1' });
    await editions().createIndex({ status: 1 }, { name: 'status_1' });
    await editions().insertMany(fixtures.map(fixture => legacyDocument(fixture.doc as Record<string, unknown>)));
  });

  test('les éditions Kickoff se relisent à l’identique avant et après la migration', async () => {
    const before = await snapshot();
    assert.ok(before.every(edition => edition !== null), 'les éditions sans discipline sont lues comme Rocket League');
    const report = await migrateArenaCollections(mongoose.connection.db!);
    assert.deepEqual(report, { editionsTagged: fixtures.length, droppedIndexes: ['number_1'] });
    assert.deepEqual(await snapshot(), before);
    assert.equal(await editions().countDocuments({ discipline: rocketLeague.view.id }), fixtures.length);
  });

  test('rejouée, elle ne change plus rien', async () => {
    await migrateArenaCollections(mongoose.connection.db!);
    assert.deepEqual(await migrateArenaCollections(mongoose.connection.db!), { editionsTagged: 0, droppedIndexes: [] });
    const names = (await editions().indexes()).map(index => index.name).sort();
    assert.deepEqual(names, ['_id_', DISCIPLINE_NUMBER_INDEX, 'status_1']);
  });

  test('une autre discipline peut ouvrir son édition #1 une fois l’index global retiré', async () => {
    const duel = { discipline: 'duel', number: 1, status: 'registration' };
    await assert.rejects(editions().insertOne({ ...duel }), /duplicate key/);
    await migrateArenaCollections(mongoose.connection.db!);
    await editions().insertOne({ ...duel });
    await assert.rejects(editions().insertOne({ ...duel }), /duplicate key/);
  });
});
