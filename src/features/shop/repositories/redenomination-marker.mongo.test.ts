import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { REDENOMINATION_MARKER, RedenominationMarkerRepository } from './redenomination-marker.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;

describe('marqueur de redénomination sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const migrations = () => mongoose.connection.db!.collection<{ _id: string; appliedAt: Date; source?: string }>('migrations');

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-redenomination-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await migrations().deleteMany({});
  });

  test('absent, la boutique reste fermée', async () => {
    assert.equal(await RedenominationMarkerRepository.isPosed(), false);
  });

  test('posé une seule fois : un second appel ne réécrit rien', async () => {
    const first = new Date('2026-12-23T10:00:00Z');
    assert.equal(await RedenominationMarkerRepository.poseOnce({ source: 'seed' }, first), true);
    assert.equal(await RedenominationMarkerRepository.poseOnce({ source: 'autre' }, new Date('2026-12-24T10:00:00Z')), false);

    assert.equal(await RedenominationMarkerRepository.isPosed(), true);
    const markers = await migrations().find().toArray();
    assert.equal(markers.length, 1);
    assert.equal(markers[0]._id, REDENOMINATION_MARKER);
    assert.equal(markers[0].source, 'seed');
    assert.deepEqual(markers[0].appliedAt, first);
  });

  test('liste les soldes positifs avec leurs reçus de versement', async () => {
    const users = mongoose.connection.db!.collection('users');
    await users.deleteMany({});
    await users.insertMany([
      { discordId: '1', profil: { money: 1056 }, mintReceipts: ['seed:tcg-demo:1'] },
      { discordId: '2', profil: { money: 0 } },
      { discordId: '3', profil: { money: 48000 } },
    ]);
    assert.deepEqual(
      (await RedenominationMarkerRepository.positiveBalances()).sort((a, b) => a.discordId.localeCompare(b.discordId)),
      [
        { discordId: '1', money: 1056, mintReceipts: ['seed:tcg-demo:1'] },
        { discordId: '3', money: 48000, mintReceipts: [] },
      ],
    );
  });

  test('ne touche pas un marqueur déjà posé par le script de redénomination', async () => {
    const applied = new Date('2026-12-01T00:00:00Z');
    await migrations().insertOne({ _id: REDENOMINATION_MARKER, appliedAt: applied, factor: 10 } as never);
    assert.equal(await RedenominationMarkerRepository.poseOnce({ source: 'seed' }), false);
    const marker = await migrations().findOne({ _id: REDENOMINATION_MARKER });
    assert.deepEqual(marker?.appliedAt, applied);
    assert.equal(marker?.source, undefined);
  });
});
