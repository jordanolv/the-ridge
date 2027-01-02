import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AscensionProfileRepository as profiles } from '../../features/ascension/repositories/ascension-profile.repository';
import { AscensionRecordRepository as records } from '../../features/ascension/repositories/ascension-record.repository';
import { AscensionService } from '../../features/ascension/services/ascension.service';
import { findAscent } from '../../features/ascension/game/autopilot';
import { DEFAULT_COURSE } from '../../features/ascension/game/courses';
import { encodeInputLog } from '../../features/ascension/game/input-log';
import { levelFor } from '../../features/ascension/game/level';
import UserModel from '../../features/user/models/user.model';
import { UserService } from '../../features/user/services/user.service';
import { BotEventBus } from '../events/bot-event-bus';
import { skinOwnership } from './skin-ownership';

const player = { id: 'alice', displayName: 'Alice' };

test('le menu conserve les droits à vie et corrige les anciens profils', async t => {
  let stored = 'givre';
  const owned = ['astronaute', 'iron-man', 'givre'];
  t.mock.method(profiles, 'characterOf', async () => stored);
  t.mock.method(profiles, 'resetIfEquipped', async () => { stored = 'aube'; });
  t.mock.method(UserService, 'ownedAscensionSkins', async () => owned);
  t.mock.method(records, 'find', async () => null);
  t.mock.method(records, 'countRanked', async () => 0);
  const menu = await AscensionService.menu(player);
  assert.deepEqual(menu.ownedSkinIds, ['iron-man', 'astronaute']);
  assert.equal(menu.characterId, 'aube');
  assert.equal(stored, 'aube');
  stored = 'iron-man';
  assert.equal((await AscensionService.menu(player)).characterId, stored);
});

test('la fin de course enregistre et annonce Aube sans droit sur le skin', async t => {
  const run = AscensionService.start(player, DEFAULT_COURSE.id)!;
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 600_000);
  t.mock.method(profiles, 'characterOf', async () => 'iron-man');
  t.mock.method(profiles, 'resetIfEquipped', async () => {});
  t.mock.method(UserService, 'ownedAscensionSkins', async () => []);
  t.mock.method(records, 'top', async () => []);
  t.mock.method(records, 'countFaster', async () => 0);
  t.mock.method(records, 'countRanked', async () => 1);
  const record = t.mock.method(records, 'recordFinish', async () => ({ bestMs: 10000, previousBestMs: null, improved: true }));
  const echo = t.mock.method(BotEventBus, 'emit', () => {});
  const inputs = encodeInputLog(findAscent(levelFor(DEFAULT_COURSE))!);
  assert.equal((await AscensionService.finish(player, run.runId, inputs)).ok, true);
  assert.equal(record.mock.calls[0].arguments[3], 'aube');
  assert.equal(echo.mock.calls[0].arguments[1].characterId, 'aube');
});

test('le débit, le reçu et la possession du skin sont écrits ensemble, sans toucher aux cartes', async t => {
  const update = t.mock.method(UserModel, 'updateOne', async () => ({ modifiedCount: 1 }));
  const outcome = await UserService.buyAscensionSkinForever('alice', 'test', 7, 'shop:essai');
  assert.equal(outcome, 'bought');
  assert.equal(update.mock.callCount(), 1);
  assert.deepEqual(update.mock.calls[0].arguments, [
    { discordId: 'alice', 'profil.money': { $gte: 7 }, 'profil.ownedAscensionSkins': { $ne: 'test' } },
    { $inc: { 'profil.money': -7 }, $addToSet: { 'profil.ownedAscensionSkins': 'test', debitReceipts: 'shop:essai' } },
  ]);
});

test('l’Astronaute s’achète à 500 RC seulement, avec la même écriture atomique', async t => {
  const buy = t.mock.method(UserService, 'buyAscensionSkinForever', async () => 'bought' as const);
  assert.throws(() => skinOwnership.buyForever('alice', 'astronaute', 750, 'shop:faux'), /indisponible/);
  assert.throws(() => skinOwnership.buyForever('alice', 'inconnu', 500, 'shop:faux'), /indisponible/);
  assert.equal(await skinOwnership.buyForever('alice', 'astronaute', 500, 'shop:astro'), 'bought');
  assert.deepEqual(buy.mock.calls.map(call => call.arguments), [['alice', 'astronaute', 500, 'shop:astro']]);
});
