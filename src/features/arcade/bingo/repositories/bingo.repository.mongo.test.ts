import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BingoStateModel from '../models/bingo-state.model';
import { BingoRepository } from './bingo.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const T0 = new Date('2026-12-23T11:00:00Z');
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const COOLDOWN = 300;
const TARGET = 77;

const play = (userId: string, num: number, seconds: number) =>
  BingoRepository.registerGuess(userId, num, at(seconds), at(seconds + COOLDOWN), num === TARGET);

describe('coups du bingo sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-bingo-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await BingoStateModel.deleteMany({});
    await BingoRepository.setActive({
      channelId: 'jeux',
      messageId: 'tableau',
      threadId: 'jeux',
      boardChannelId: 'jeux',
      originalSlowmode: 0,
      target: TARGET,
      bonusNumbers: [40],
      startedAt: T0,
    });
  });

  test('un coup valide est enregistré avec la fin de son temps de recharge', async () => {
    const result = await play('alice', 12, 0);
    assert.equal(result?.firstOfGame, true);
    assert.deepEqual(result?.state.activeGuesses, [12]);
    assert.equal(result?.state.activeLastGuesserId, 'alice');
    assert.equal(result?.state.activeCooldownUntil?.get('alice')?.getTime(), at(COOLDOWN).getTime());
  });

  test('refusés sans rien écrire : deux d’affilée, numéro déjà sorti, temps de recharge en cours', async () => {
    await play('alice', 12, 0);
    assert.equal(await play('alice', 13, 1000), null, 'deux d’affilée');
    assert.equal(await play('bob', 12, 1), null, 'déjà sorti');
    assert.ok(await play('bob', 13, 2));
    assert.equal(await play('alice', 14, 10), null, 'temps de recharge');

    const later = await play('alice', 14, COOLDOWN);
    assert.equal(later?.firstOfGame, false);
    assert.deepEqual(later?.state.activeGuesses, [12, 13, 14]);
    assert.deepEqual(later?.state.activeGuessers, ['alice', 'bob', 'alice']);
  });

  test('deux joueurs sur le même numéro au même instant : un seul l’obtient', async () => {
    const results = await Promise.all([play('bob', 50, 0), play('carol', 50, 0)]);
    assert.equal(results.filter(Boolean).length, 1);
    const state = await BingoRepository.get();
    assert.deepEqual(state?.activeGuesses, [50]);
  });

  test('coup gagnant : la partie se ferme dans la même écriture, plus aucun coup ni bonus', async () => {
    await play('alice', 12, 0);
    const win = await play('bob', TARGET, 1);
    assert.equal(win?.state.activeWinnerId, 'bob');

    assert.equal(await play('carol', 13, 2), null);
    assert.equal(await BingoRepository.claimBonus(40), false);
    const state = await BingoRepository.get();
    assert.deepEqual(state?.activeGuesses, [12, TARGET]);
    assert.deepEqual(state?.activeBonusNumbers, [40]);
  });

  test('deux joueurs sur le nombre mystère au même instant : un seul gagnant', async () => {
    const results = await Promise.all([play('bob', TARGET, 0), play('carol', TARGET, 0)]);
    assert.equal(results.filter(Boolean).length, 1);
  });

  test('un bonus n’est réclamé qu’une fois et reste affichable', async () => {
    assert.equal(await BingoRepository.claimBonus(40), true);
    assert.equal(await BingoRepository.claimBonus(40), false);
    const state = await BingoRepository.get();
    assert.deepEqual(state?.activeBonusNumbers, []);
    assert.deepEqual(state?.activeBonusFound, [40]);
  });

  test('fin de partie : plus aucun coup accepté, temps de recharge effacés', async () => {
    await play('alice', 12, 0);
    await BingoRepository.clearActive();
    assert.equal(await play('bob', 13, 1), null);
    const state = await BingoStateModel.findOne().lean();
    assert.equal(state?.activeCooldownUntil, undefined);
    assert.equal(state?.activeOriginalSlowmode, undefined);
    assert.equal(state?.activeWinnerId, undefined);
  });
});
