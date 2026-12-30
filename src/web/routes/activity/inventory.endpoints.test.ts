import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { COLOR_ROLE_ITEM_ID, PROFILE_THEME_ITEM_ID, fakeInventoryFixture } from '../../../features/activity/testing/inventory-fakes';
import { inventoryEndpoints } from './inventory.endpoints';

stubDiscordIdentity();

async function server() {
  const expiresAt = new Date('2026-06-09T10:00:00Z');
  const fixture = fakeInventoryFixture({
    accounts: {
      alice: {
        money: 300,
        exp: 50,
        totalDailies: 5,
        dailyStreak: 7,
        lastDailyClaimDate: null,
        cardTheme: 'crepuscule',
        packs: { sentier: 4, falaise: 2, sommet: 1 },
      },
      bob: {
        money: 80,
        exp: 10,
        totalDailies: 1,
        dailyStreak: 2,
        lastDailyClaimDate: null,
        cardTheme: null,
        packs: { sentier: 0, falaise: 0, sommet: 0 },
      },
    },
    rentals: [
      { userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt },
      { userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'ff8800', expiresAt },
    ],
  });

  const app = express();
  app.use(express.json());
  const router = express.Router();
  inventoryEndpoints(() => fixture.deps)(router, { client: fakeActivityClient });
  app.use(router);

  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;

  const get = async (path: string, token: string | null) => {
    const response = await realFetch(`${base}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const contentType = response.headers.get('content-type') ?? '';
    return {
      status: response.status,
      cacheControl: response.headers.get('cache-control'),
      contentType,
      body: contentType.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()),
    };
  };

  const post = async (path: string, token: string | null, body: unknown = {}) => {
    const response = await realFetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      cacheControl: response.headers.get('cache-control'),
      body: response.headers.get('content-type')?.includes('json') ? await response.json() : null,
    };
  };

  return { fixture, get, post, close: () => listening.close() };
}

test('toutes les routes inventaire et daily exigent un jeton Discord valide (401 sinon)', async () => {
  const { fixture, get, post, close } = await server();
  try {
    assert.equal((await get('/api/activity/inventory', null)).status, 401);
    assert.equal((await get('/api/activity/inventory', 'invalide')).status, 401);
    assert.equal((await get('/api/activity/inventory/themes/classique/preview', null)).status, 401);
    assert.equal((await get('/api/activity/daily', null)).status, 401);
    assert.equal((await post('/api/activity/daily/claim', null)).status, 401);
    assert.equal((await post('/api/activity/inventory/theme', null, { themeId: 'classique' })).status, 401);
    assert.equal((await post('/api/activity/inventory/color-role', null, { primary: '#ff8800' })).status, 401);
    assert.equal((await post('/api/activity/inventory/layout', null, { slots: ['pack:sentier'] })).status, 401);
    assert.equal(fixture.bagLayouts.size, 0);
    assert.deepEqual(fixture.economyLogs, []);
    assert.deepEqual(fixture.appliedRoles, []);
  } finally {
    close();
  }
});

test('confidentialité stricte : bob ne peut ni lire ni modifier l’inventaire, le daily ou les cosmétiques d’alice', async () => {
  const { fixture, get, post, close } = await server();
  try {
    const bobInventory = await get('/api/activity/inventory?userId=alice', 'jeton-bob');
    assert.equal(bobInventory.status, 200);
    assert.equal(bobInventory.cacheControl, 'private, no-store');
    assert.deepEqual(bobInventory.body.peakHunters.packs, { sentier: 0, falaise: 0, sommet: 0 });
    assert.equal(bobInventory.body.themes.hasOwnedPaidThemes, false);
    assert.equal(bobInventory.body.colorRole.active, false);
    assert.equal(bobInventory.body.balance, 80);

    const bobDailyStatus = await get('/api/activity/daily?userId=alice', 'jeton-bob');
    assert.equal(bobDailyStatus.status, 200);
    assert.equal(bobDailyStatus.cacheControl, 'private, no-store');
    assert.equal(bobDailyStatus.body.canClaim, true);

    const bobDaily = await post('/api/activity/daily/claim', 'jeton-bob', { userId: 'alice' });
    assert.equal(bobDaily.status, 200);
    assert.equal(bobDaily.body.ok, true);
    assert.equal(fixture.accounts.get('bob')?.money, 86);
    assert.equal(fixture.accounts.get('alice')?.money, 300);

    const bobTheme = await post('/api/activity/inventory/theme', 'jeton-bob', { userId: 'alice', themeId: 'crepuscule' });
    assert.equal(bobTheme.status, 200);
    assert.deepEqual(bobTheme.body, { ok: false, reason: 'not-owned' });
    assert.equal(fixture.accounts.get('alice')?.cardTheme, 'crepuscule');

    const bobColor = await post('/api/activity/inventory/color-role', 'jeton-bob', { userId: 'alice', primary: '#123456' });
    assert.equal(bobColor.status, 200);
    assert.deepEqual(bobColor.body, { ok: false, reason: 'no-rental' });
    assert.deepEqual(fixture.appliedRoles, []);
  } finally {
    close();
  }
});

test('double clic HTTP simultané sur POST /api/activity/daily/claim : 1 seul gain', async () => {
  const { fixture, post, close } = await server();
  try {
    const [first, second] = await Promise.all([
      post('/api/activity/daily/claim', 'jeton-alice'),
      post('/api/activity/daily/claim', 'jeton-alice'),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const successes = [first.body, second.body].filter(body => body.ok);
    const failures = [first.body, second.body].filter(body => !body.ok);
    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);
    assert.equal(failures[0].reason, 'already-claimed');
    assert.equal(fixture.accounts.get('alice')?.money, 306);
    assert.deepEqual(fixture.economyLogs, [{ userId: 'alice', money: 6 }]);
  } finally {
    close();
  }
});

test('aperçu /me et validation des payloads', async () => {
  const { get, post, close } = await server();
  try {
    const ownedPreview = await get('/api/activity/inventory/themes/crepuscule/preview', 'jeton-alice');
    assert.equal(ownedPreview.status, 200);
    assert.equal(ownedPreview.cacheControl, 'private, no-store');
    assert.ok(ownedPreview.contentType.includes('image/png'));

    const unownedPreview = await get('/api/activity/inventory/themes/crepuscule/preview', 'jeton-bob');
    assert.equal(unownedPreview.status, 403);

    const unknownPreview = await get('/api/activity/inventory/themes/inconnu/preview', 'jeton-alice');
    assert.equal(unknownPreview.status, 404);

    assert.equal((await post('/api/activity/inventory/theme', 'jeton-alice', {})).status, 400);
    assert.equal((await post('/api/activity/inventory/color-role', 'jeton-alice', {})).status, 400);
    assert.equal((await post('/api/activity/inventory/color-role', 'jeton-alice', { primary: '#ff8800', secondary: 123 })).status, 400);
  } finally {
    close();
  }
});

test('la disposition du sac est propre à chaque membre et survit au rechargement de l’inventaire', async () => {
  const { fixture, get, post, close } = await server();
  try {
    const saved = await post('/api/activity/inventory/layout', 'jeton-alice', { slots: [null, 'pack:falaise', 'pack:sentier'] });
    assert.equal(saved.status, 200);
    assert.equal(saved.cacheControl, 'private, no-store');
    assert.deepEqual(saved.body, { ok: true, bagLayout: [null, 'pack:falaise', 'pack:sentier'] });

    const bobTry = await post('/api/activity/inventory/layout', 'jeton-bob', { userId: 'alice', slots: ['pack:sommet'] });
    assert.deepEqual(bobTry.body, { ok: true, bagLayout: ['pack:sommet'] });

    assert.deepEqual((await get('/api/activity/inventory', 'jeton-alice')).body.bagLayout, [null, 'pack:falaise', 'pack:sentier']);
    assert.deepEqual((await get('/api/activity/inventory', 'jeton-bob')).body.bagLayout, ['pack:sommet']);

    const invalid = await post('/api/activity/inventory/layout', 'jeton-alice', { slots: ['pack:falaise', 'pack:falaise'] });
    assert.deepEqual(invalid.body, { ok: false, reason: 'invalid-layout' });
    assert.deepEqual(fixture.bagLayouts.get('alice'), [null, 'pack:falaise', 'pack:sentier']);
  } finally {
    close();
  }
});
