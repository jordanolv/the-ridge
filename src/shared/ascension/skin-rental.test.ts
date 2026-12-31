import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AscensionProfileRepository as profiles } from '../../features/ascension/repositories/ascension-profile.repository';
import { AscensionRecordRepository as records } from '../../features/ascension/repositories/ascension-record.repository';
import { AscensionService } from '../../features/ascension/services/ascension.service';
import { findAscent } from '../../features/ascension/game/autopilot';
import { DEFAULT_COURSE } from '../../features/ascension/game/courses';
import { encodeInputLog } from '../../features/ascension/game/input-log';
import { levelFor } from '../../features/ascension/game/level';
import { ShopRentalRepository as rentals } from '../../features/shop/repositories/shop-rental.repository';
import { BotEventBus } from '../events/bot-event-bus';
import { prepareSkinRental, revokeSkin } from './skin-rental';

const player = { id: 'alice', displayName: 'Alice' };

test('menu, renouvellement, remplacement et expiration ne modifient que le skin concerné', async t => {
  const expiresAt = Date.now() + 60_000;
  let stored = 'glacier';
  let active = true;
  t.mock.method(profiles, 'characterOf', async () => stored);
  t.mock.method(profiles, 'resetIfEquipped', async (_id: string, skin: string) => {
    if (stored === skin) stored = 'aube';
  });
  t.mock.method(rentals, 'findActive', async () => active ? { variantId: 'glacier', expiresAt: new Date(expiresAt) } : null);
  t.mock.method(records, 'find', async () => null);
  t.mock.method(records, 'countRanked', async () => 0);
  const menu = await AscensionService.menu(player);
  assert.deepEqual(menu.activeSkin, { id: 'glacier', expiresAt });
  assert.equal(menu.characterId, 'glacier');
  await prepareSkinRental(player.id, 'glacier');
  await revokeSkin(player.id, 'glacier');
  assert.equal(stored, 'glacier');
  await prepareSkinRental(player.id, 'volcan');
  assert.equal(stored, 'aube');
  stored = 'glacier';
  active = false;
  await revokeSkin(player.id, 'glacier');
  assert.equal(stored, 'aube');
  stored = 'givre';
  const fallback = await AscensionService.menu(player);
  assert.equal(fallback.activeSkin, null);
  assert.equal(fallback.characterId, 'aube');
  assert.equal(stored, 'aube');
});

test('la fin de course enregistre et annonce Aube si la location a expiré', async t => {
  const run = AscensionService.start(player, DEFAULT_COURSE.id)!;
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 600_000);
  t.mock.method(profiles, 'characterOf', async () => 'glacier');
  t.mock.method(profiles, 'resetIfEquipped', async () => {});
  t.mock.method(rentals, 'findActive', async () => null);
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
