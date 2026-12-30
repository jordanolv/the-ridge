import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import EnigmeStateModel from '../models/enigme-state.model';
import { EnigmeRepository } from './enigme.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const SALON = 'jeux';
const MAX = 3;

describe('essais de l’énigme sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-enigme-attempts-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await EnigmeStateModel.deleteMany({});
    await EnigmeStateModel.create({ activeThreadId: SALON, attempts: {}, solvers: [] });
  });

  test('réponses envoyées ensemble : jamais plus d’essais que permis', async () => {
    const taken = await Promise.all(Array.from({ length: 5 }, () => EnigmeRepository.claimAttempt('alice', SALON, MAX)));

    assert.deepEqual(taken.filter((n) => n !== null).sort(), [1, 2, 3]);
    assert.equal(taken.filter((n) => n === null).length, 2);
  });

  test('déjà trouvée : plus d’essai, et une seule entrée au classement', async () => {
    assert.equal(await EnigmeRepository.addSolver('alice', new Date(), 1_000, false), true);
    assert.equal(await EnigmeRepository.addSolver('alice', new Date(), 2_000, false), false);
    assert.equal(await EnigmeRepository.claimAttempt('alice', SALON, MAX), null);

    const state = await EnigmeStateModel.findOne().lean();
    assert.equal(state?.solvers?.length, 1);
  });

  test('énigme remplacée entre-temps : l’essai n’est pas compté', async () => {
    assert.equal(await EnigmeRepository.claimAttempt('alice', 'ancien-salon', MAX), null);
    const state = await EnigmeStateModel.findOne().lean();
    assert.equal(state?.attempts?.alice, undefined);
  });
});
