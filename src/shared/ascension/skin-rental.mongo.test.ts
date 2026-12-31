import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Guild } from 'discord.js';
import mongoose from 'mongoose';
import { AscensionProfileRepository } from '../../features/ascension/repositories/ascension-profile.repository';
import { AscensionService } from '../../features/ascension/services/ascension.service';
import ShopRentalModel from '../../features/shop/models/shop-rental.model';
import { RedenominationMarkerRepository } from '../../features/shop/repositories/redenomination-marker.repository';
import { ShopRentalRepository } from '../../features/shop/repositories/shop-rental.repository';
import { ShopService } from '../../features/shop/services/shop.service';
import UserModel from '../../features/user/models/user.model';

const uri = process.env.MONGODB_TEST_URI;

test('location Ascension sur Mongo, remplacement, cumul et cron', { skip: uri ? false : 'MONGODB_TEST_URI absent' }, async t => {
  await mongoose.connect(uri!, { dbName: `the-ridge-test-skins-${process.pid}` });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await RedenominationMarkerRepository.poseOnce({ source: 'test' });
  const player = { id: 'alice', displayName: 'Alice' };
  const filter = { userId: player.id, itemId: 'ascension-skin' };
  const buy = (variantId: string) => ShopService.purchaseByUserId({ ...filter, variantId, requestId: `buy-${variantId}` });
  await UserModel.create({ discordId: player.id, name: player.displayName, profil: { money: 80 } });
  assert.equal((await buy('glacier')).ok, true);
  assert.equal(await AscensionService.setCharacter(player, 'glacier'), 'ok');
  const first = await ShopRentalModel.findOne(filter).orFail();
  assert.equal((await buy('volcan')).ok, true);
  assert.equal(await ShopRentalRepository.removeExpired(first), false);
  assert.equal(await ShopRentalModel.countDocuments(filter), 1);
  const second = await ShopRentalModel.findOne(filter).orFail();
  assert.equal(second.variantId, 'volcan');
  assert.equal(second.expiresAt.getTime() - first.expiresAt.getTime(), 30 * 86_400_000);
  assert.equal(await AscensionProfileRepository.characterOf(player.id), 'aube');
  assert.equal(await AscensionService.setCharacter(player, 'volcan'), 'ok');
  await ShopRentalModel.updateOne(filter, { $set: { expiresAt: new Date(0) } });
  assert.equal(await ShopService.expireDue({} as Guild), 1);
  assert.equal(await AscensionProfileRepository.characterOf(player.id), 'aube');
  assert.equal(await ShopRentalModel.countDocuments(filter), 0);
});
