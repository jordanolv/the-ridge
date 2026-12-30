import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import UserModel from '../../features/user/models/user.model';
import UserMountainsModel from '../../features/peak-hunters/models/user-mountains.model';
import { UserService } from '../../features/user/services/user.service';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const DAY_MS = 86_400_000;
const days = (count: number, amount: (index: number) => Record<string, number>) =>
  Array.from({ length: count }, (_, index) => ({ date: new Date(Date.UTC(2026, 0, 1) + index * DAY_MS), ...amount(index) }));

describe('lectures de l’Accueil sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-home-snapshots-${process.pid}` });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await UserModel.deleteMany({});
    await UserMountainsModel.deleteMany({});
  });

  test('le profil de l’Accueil garde ce qu’il affiche et laisse les historiques par jour en base', async () => {
    const lastDailyClaimDate = new Date(Date.UTC(2026, 11, 29));
    await UserModel.collection.insertOne({
      discordId: 'u1',
      name: 'Jordan',
      profil: { money: 420, exp: 1234, lvl: 7, cardTheme: 'sombre' },
      stats: {
        totalMsg: 900,
        voiceTime: 36_000,
        dailyStreak: 4,
        activityPoints: 1500,
        lastWeekActivityPoints: 2000,
        partyParticipated: 3,
        totalDailies: 40,
        lastDailyClaimDate,
        quiz: { totalAnswered: 12 },
        arcade: { shifumi: { wins: 2, losses: 1 } },
        messageHistory: days(365, index => ({ count: index })),
        voiceHistory: days(365, () => ({ time: 3600 })),
      },
      mintReceipts: Array.from({ length: 200 }, (_, index) => `receipt-${index}`),
    });

    const snapshot = await UserService.homeSnapshot('u1');
    assert.ok(snapshot);
    assert.deepEqual(snapshot.profil, { money: 420, exp: 1234, lvl: 7, cardTheme: 'sombre' });
    assert.deepEqual(snapshot.stats, {
      totalMsg: 900,
      voiceTime: 36_000,
      dailyStreak: 4,
      activityPoints: 1500,
      lastWeekActivityPoints: 2000,
      partyParticipated: 3,
      totalDailies: 40,
      lastDailyClaimDate,
      quiz: { totalAnswered: 12 },
      arcade: { shifumi: { wins: 2, losses: 1 } },
    });
    assert.equal('mintReceipts' in snapshot, false);
    assert.equal(await UserService.homeSnapshot('absent'), null);
  });

  test('les stocks de l’Accueil gardent les montagnes possédées sans les reçus d’ouverture', async () => {
    await UserMountainsModel.collection.insertOne({
      userId: 'u1',
      unlockedMountains: [{ mountainId: 'Everest', unlockedAt: new Date(), rarity: 'legendary' }],
      sentierTickets: 1,
      falaiseTickets: 2,
      sommetTickets: 3,
      sentierPacks: 4,
      falaisePacks: 5,
      sommetPacks: 6,
      fragments: 7,
      packOpenings: Array.from({ length: 50 }, (_, index) => ({ openingId: `o${index}`, requestId: `r${index}`, tier: 'sentier', cards: [], openedAt: new Date() })),
      giftReceipts: ['christmas-gift:1'],
    });

    const snapshot = await UserMountainsRepository.stockSnapshot('u1');
    assert.ok(snapshot);
    assert.deepEqual(snapshot.unlockedMountains, [{ mountainId: 'Everest' }]);
    assert.deepEqual(
      [snapshot.sentierTickets, snapshot.falaiseTickets, snapshot.sommetTickets, snapshot.sentierPacks, snapshot.falaisePacks, snapshot.sommetPacks, snapshot.fragments],
      [1, 2, 3, 4, 5, 6, 7],
    );
    assert.equal('packOpenings' in snapshot, false);
    assert.equal('giftReceipts' in snapshot, false);
  });
});
