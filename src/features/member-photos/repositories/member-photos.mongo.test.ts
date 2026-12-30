import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import MemberPhotosModel from '../models/member-photos.model';
import { mongoMemberPhotosRepository as repository, type MemberPhotoRecord } from './member-photos.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = '111111111111111111';
const ALICE = '444444444444444444';
const at = new Date('2026-12-29T12:00:00Z');
const photo = (slot: number, fileId: string): MemberPhotoRecord => ({ slot, fileId, width: 900, height: 1200, bytes: 1000, uploadedAt: at });

describe('fiches Mes photos sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-member-photos-${process.pid}` });
    await MemberPhotosModel.syncIndexes();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(() => MemberPhotosModel.deleteMany({}));

  test('création unique, puis remplacement seulement depuis la révision lue', async () => {
    assert.equal(await repository.savePhotos(GUILD, ALICE, null, [photo(0, 'a')], at), true);
    assert.equal(await repository.savePhotos(GUILD, ALICE, null, [photo(0, 'b')], at), false);

    assert.equal(await repository.savePhotos(GUILD, ALICE, 1, [photo(0, 'a'), photo(1, 'c')], at), true);
    assert.equal(await repository.savePhotos(GUILD, ALICE, 1, [photo(0, 'z')], at), false);
    const saved = await repository.find(GUILD, ALICE);
    assert.equal(saved?.revision, 2);
    assert.deepEqual(saved?.photos.map(entry => entry.fileId), ['a', 'c']);
    assert.equal(saved?.review?.status, 'pending');
  });

  test('validation liée à la révision, annulée par un remplacement, effacée avec la fiche', async () => {
    await repository.savePhotos(GUILD, ALICE, null, [photo(0, 'a'), photo(1, 'b')], at);
    const generation = (await repository.find(GUILD, ALICE))!.generation;
    assert.match(generation, /^[0-9a-f-]{36}$/);
    assert.equal(await repository.review(GUILD, ALICE, { generation, revision: 2 }, { status: 'approved', revision: 2, reviewerId: 'j', reviewedAt: at }), null);
    assert.equal(await repository.review(GUILD, ALICE, { generation: 'autre', revision: 1 }, { status: 'approved', revision: 1, reviewerId: 'j', reviewedAt: at }), null);
    assert.equal((await repository.review(GUILD, ALICE, { generation, revision: 1 }, { status: 'approved', revision: 1, reviewerId: 'j', reviewedAt: at }))?.review?.status, 'approved');

    await repository.savePhotos(GUILD, ALICE, 1, [photo(0, 'a'), photo(1, 'c')], at);
    assert.equal((await repository.find(GUILD, ALICE))?.review?.status, 'pending');

    assert.deepEqual((await repository.removeAll(GUILD, ALICE))?.photos.map(entry => entry.fileId), ['a', 'c']);
    assert.equal(await repository.find(GUILD, ALICE), null);
    assert.equal((await repository.listAll()).length, 0);

    await repository.savePhotos(GUILD, ALICE, null, [photo(0, 'd')], at);
    assert.notEqual((await repository.find(GUILD, ALICE))?.generation, generation);
  });
});
