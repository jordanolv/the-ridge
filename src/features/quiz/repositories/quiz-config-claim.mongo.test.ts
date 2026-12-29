import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import QuizConfigModel from '../models/quiz-config.model';
import { QuizConfigRepository } from './quiz-config.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const SESSION = '2026-12-29-quiz';

describe('réponse au quiz sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-quiz-claim-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await QuizConfigModel.deleteMany({});
    await QuizConfigModel.create({
      activeSessionId: SESSION,
      activeThemeChoices: { alice: 'q1', bob: 'q1' },
      activeAnswers: {},
      activeAnswerCorrect: {},
      firstCorrectByQuestion: {},
    });
  });

  test('double clic : une seule réponse enregistrée, donc une seule récompense', async () => {
    const results = await Promise.all([
      QuizConfigRepository.claimAnswer('alice', 2, 'q1', true, SESSION),
      QuizConfigRepository.claimAnswer('alice', 1, 'q1', false, SESSION),
    ]);

    assert.equal(results.filter((r) => r.claimed).length, 1);
    const config = await QuizConfigModel.findOne().lean();
    const winner = results[0]!.claimed ? 2 : 1;
    assert.equal(config?.activeAnswers?.alice, winner);
  });

  test('deux bonnes réponses ensemble : un seul premier', async () => {
    const results = await Promise.all([
      QuizConfigRepository.claimAnswer('alice', 2, 'q1', true, SESSION),
      QuizConfigRepository.claimAnswer('bob', 2, 'q1', true, SESSION),
    ]);

    assert.deepEqual(results.map((r) => r.claimed), [true, true]);
    assert.equal(results.filter((r) => r.isFirst).length, 1);
  });

  test('autre thème ou quiz remplacé entre-temps : rien n’est écrit', async () => {
    assert.equal((await QuizConfigRepository.claimAnswer('alice', 0, 'q2', true, SESSION)).claimed, false);
    assert.equal((await QuizConfigRepository.claimAnswer('alice', 0, 'q1', true, '2026-12-28-quiz')).claimed, false);
    const config = await QuizConfigModel.findOne().lean();
    assert.deepEqual(config?.activeAnswers ?? {}, {});
  });
});
