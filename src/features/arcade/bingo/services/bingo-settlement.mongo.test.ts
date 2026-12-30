import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BingoStateModel from '../models/bingo-state.model';
import { BingoRepository } from '../repositories/bingo.repository';
import UserModel from '../../../user/models/user.model';
import { UserService } from '../../../user/services/user.service';
import { LevelingService } from '../../../leveling/services/leveling.service';
import GameResultModel from '../../results/models/game-result.model';
import { GameResultRepository } from '../../results/repositories/game-result.repository';
import AppConfigModel from '../../../discord/models/app-config.model';
import { ArcadeStatsService } from '../../services/arcade-stats.service';
import BotLogModel from '../../../../shared/logs/bot-log.model';
import { mintOnce } from '../../../../shared/economy/wallet';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const T0 = new Date('2026-12-30T11:00:00Z');
const KEY = `bingo:${T0.getTime()}`;
const times = <T>(n: number, run: () => Promise<T>) => Promise.all(Array.from({ length: n }, run));

describe('versements rejouables d’une victoire de bingo sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-bingo-settlement-${process.pid}` });
    await GameResultModel.syncIndexes();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([BingoStateModel.deleteMany({}), UserModel.deleteMany({}), GameResultModel.deleteMany({}), AppConfigModel.deleteMany({}), BotLogModel.deleteMany({})]);
  });

  test('bail de versement : une seule reprise à la fois, reprise possible à l’échéance, jamais sur une autre partie', async () => {
    await BingoRepository.setActive({ channelId: 'jeux', messageId: 'm', threadId: 'jeux', boardChannelId: 'jeux', originalSlowmode: 0, target: 77, bonusNumbers: [], startedAt: T0 });
    assert.ok(await BingoRepository.registerGuess('ada', 77, T0, T0, true));
    const lease = new Date(T0.getTime() + 120_000);
    const claims = await times(5, () => BingoRepository.claimSettlement(T0, T0, lease));
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(await BingoRepository.claimSettlement(T0, new Date(T0.getTime() + 60_000), lease), false);
    assert.equal(await BingoRepository.claimSettlement(T0, new Date(T0.getTime() + 120_000), new Date(T0.getTime() + 240_000)), true);
    assert.equal(await BingoRepository.claimSettlement(new Date(0), new Date(T0.getTime() + 999_999), lease), false);

    await BingoRepository.clearActive(new Date(0));
    assert.equal((await BingoRepository.get())?.activeWinnerId, 'ada', 'une reprise tardive n’efface pas une autre partie');
    await BingoRepository.clearActive(T0);
    const cleared = await BingoRepository.get();
    assert.equal(cleared?.activeWinnerId, undefined);
    assert.equal(cleared?.activeSettleUntil, undefined);
  });

  test('gain, victoire et XP, niveau : écritures simultanées avec le même reçu comptées une fois', async () => {
    await UserService.ensureAccount('ada');
    const start = (await UserModel.findOne({ discordId: 'ada' }).lean<any>()).profil.money;
    await times(5, () => mintOnce('ada', 40, 'Bingo — gain', `${KEY}:gain`));
    await times(5, () => UserService.recordArcadeWinOnce('ada', 'bingo', 600, `${KEY}:win`));
    await UserModel.updateOne({ discordId: 'ada' }, { $set: { 'profil.lvl': 1 } });
    await UserModel.updateOne({ discordId: 'ada' }, { $set: { 'profil.exp': LevelingService.getXpToLevelUp(1) } });
    await times(3, () => LevelingService.catchUpLevel('ada'));

    const ada = await UserModel.findOne({ discordId: 'ada' }).lean<any>();
    assert.equal(ada.profil.money, start + 40);
    assert.equal(ada.stats.arcade.bingo.wins, 1);
    assert.equal(ada.profil.lvl, 2);
    assert.equal(await BotLogModel.countDocuments({ kind: 'economy', userId: 'ada', ref: `${KEY}:gain` }), 1);
  });

  test('victoire d’un membre sans compte : le compte est créé, XP et victoire comptées une fois', async () => {
    await times(3, () => UserService.recordArcadeWinOnce('neo', 'bingo', 600, `${KEY}:win`));
    const neo = await UserModel.findOne({ discordId: 'neo' }).lean<any>();
    assert.equal(neo.stats.arcade.bingo.wins, 1);
    assert.equal(neo.profil.exp, 600);
    assert.equal(await UserModel.countDocuments({ discordId: 'neo' }), 1);
  });

  test('résultat et compteur de parties : rejoués en parallèle, une ligne et un incrément', async () => {
    await AppConfigModel.create({});
    await times(5, () => GameResultRepository.recordOnce('bingo', 'ada', KEY, 1, { attempts: 5 }));
    await times(5, () => ArcadeStatsService.incrementTotalGamesOnce('bingo', KEY));
    await GameResultRepository.record('bingo', 'bob');
    await GameResultRepository.record('bingo', 'bob');

    assert.equal(await GameResultModel.countDocuments({ ref: KEY }), 1);
    assert.equal(await GameResultModel.countDocuments({ userId: 'bob' }), 2, 'les résultats sans clé ne sont pas touchés par l’index');
    const config = await AppConfigModel.findOne().lean<any>();
    assert.equal(config.features.arcade.bingo.stats.totalGames, 1);
  });
});
