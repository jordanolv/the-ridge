import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Guild } from 'discord.js';
import mongoose from 'mongoose';
import UserModel from '../../user/models/user.model';
import ShopRentalModel from '../models/shop-rental.model';
import { RedenominationMarkerRepository } from '../repositories/redenomination-marker.repository';
import { permanentThemeItemId } from '../catalog';
import { ShopService } from './shop.service';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const DESIGN_2026 = permanentThemeItemId('2026');

describe('design 2026 à vie sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  const account = (discordId: string) => UserModel.findOne({ discordId }).lean();

  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-shop-forever-${process.pid}` });
    await RedenominationMarkerRepository.poseOnce({ source: 'test' });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await UserModel.deleteMany({});
    await ShopRentalModel.deleteMany({});
  });

  test('749 RC refusés, 750 RC achètent une fois pour toutes, sans équiper', async () => {
    await UserModel.create({ discordId: 'alice', name: 'Alice', profil: { money: 749 } });
    const poor = await ShopService.purchaseByUserId({ userId: 'alice', itemId: DESIGN_2026, requestId: 'r-749' });
    assert.deepEqual(poor.ok ? null : poor.reason, 'funds');
    assert.equal((await account('alice'))?.profil.money, 749);

    await UserModel.updateOne({ discordId: 'alice' }, { $inc: { 'profil.money': 1 } });
    const bought = await ShopService.purchaseByUserId({ userId: 'alice', itemId: DESIGN_2026, requestId: 'r-750' });
    assert.equal(bought.ok && bought.total, 750);

    const after = await account('alice');
    assert.equal(after?.profil.money, 0);
    assert.deepEqual(after?.profil.ownedCardThemes, ['2026']);
    assert.equal(after?.profil.cardTheme, undefined);
    assert.equal(await ShopRentalModel.countDocuments({ userId: 'alice' }), 0);
  });

  test('dix achats simultanés avec des clés différentes : un seul débit', async () => {
    await UserModel.create({ discordId: 'bob', name: 'Bob', profil: { money: 10_000 } });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => ShopService.purchaseByUserId({ userId: 'bob', itemId: DESIGN_2026, requestId: `r-${i}` })),
    );

    assert.equal(results.filter(result => result.ok).length, 1);
    assert.ok(results.every(result => result.ok || result.reason === 'owned'));
    const after = await account('bob');
    assert.equal(after?.profil.money, 9_250);
    assert.deepEqual(after?.profil.ownedCardThemes, ['2026']);
  });

  test('l’expiration d’une location ne retire pas le design 2026 équipé, seulement le design loué', async () => {
    const past = new Date(Date.now() - 60_000);
    await UserModel.create([
      { discordId: 'carla', name: 'Carla', profil: { money: 0, cardTheme: '2026', ownedCardThemes: ['2026'] } },
      { discordId: 'dan', name: 'Dan', profil: { money: 0, cardTheme: 'aurore' } },
    ]);
    await ShopRentalModel.create([
      { userId: 'carla', itemId: 'profile-theme', variantId: 'aurore', expiresAt: past },
      { userId: 'dan', itemId: 'profile-theme', variantId: 'aurore', expiresAt: past },
    ]);

    assert.equal(await ShopService.expireDue({} as Guild), 2);

    const carla = await account('carla');
    assert.equal(carla?.profil.cardTheme, '2026');
    assert.deepEqual(carla?.profil.ownedCardThemes, ['2026']);
    assert.equal((await account('dan'))?.profil.cardTheme, undefined);
  });
});
