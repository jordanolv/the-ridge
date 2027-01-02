import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { ActivityExpeditionsService } from '../../../features/activity/services/activity-expeditions.service';
import { ActivityShopService, type ActivityShopDeps } from '../../../features/activity/services/activity-shop.service';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { DailyMountainService } from '../../../features/peak-hunters/services/daily-mountain.service';
import { MountainService } from '../../../features/peak-hunters/services/mountain.service';
import { RaidRepository } from '../../../features/peak-hunters/repositories/raid.repository';
import { UserMountainsRepository } from '../../../features/peak-hunters/repositories/user-mountains.repository';
import { VoiceSessionService } from '../../../features/voice/services/voice-session.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { findItem, PACK_WEEKLY_BUDGET, shopGateway } from '../../../shared/shop';
import expeditionsEndpoints from './expeditions.endpoints';
import shopEndpoints from './shop.endpoints';

stubDiscordIdentity();

async function server() {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  shopEndpoints(router, { client: fakeActivityClient });
  expeditionsEndpoints(router, { client: fakeActivityClient });
  app.use(router);

  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;

  const get = async (route: string, token?: string) => {
    const response = await realFetch(`${base}${route}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return response.status;
  };

  const post = async (route: string, token: string, body: unknown = {}) => {
    const response = await realFetch(`${base}${route}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.status;
  };

  return { get, post, close: () => listening.close() };
}

test('routes boutique et expéditions : authentification obligatoire et validation stricte des entrées', async () => {
  const { get, post, close } = await server();
  try {
    assert.equal(await get('/api/activity/shop'), 401);
    assert.equal(await get('/api/activity/shop', 'faux'), 401);
    assert.equal(await get('/api/activity/expeditions'), 401);
    assert.equal(await post('/api/activity/shop/buy', 'faux', { itemId: 'pack-sentier', requestId: 'clic-0001' }), 401);
    assert.equal(await post('/api/activity/expeditions/launch', 'faux', { tier: 'sentier', requestId: 'clic-0001' }), 401);

    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'pack-sentier' }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'pack-sentier', requestId: { $gt: '' } }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: '../secret', requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'pack-sentier', quantity: 0, requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'pack-sentier', quantity: 7, requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'pack-sentier', quantity: 1.5, requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/shop/buy', 'jeton-alice', { itemId: 'role-color', variantId: '../bad', requestId: 'clic-0001' }), 400);

    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'sentier' }), 400);
    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'diamant', requestId: 'clic-0001' }), 400);
    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'sentier', requestId: 'court' }), 400);
  } finally {
    close();
  }
});

test('lancement d’expéditions : count optionnel (1 par défaut), entier de 1 à 10, transmis tel quel au service', async () => {
  const { post, close } = await server();
  const original = ActivityExpeditionsService.launch;
  const requests: unknown[] = [];
  ActivityExpeditionsService.launch = async (_userId, request) => {
    requests.push(request);
    return { ok: false, reason: 'no-ticket' };
  };
  try {
    for (const count of [0, 11, 1.5, '5', -1, null]) {
      assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'sentier', requestId: 'clic-0001', count }), 400, `count ${count}`);
    }
    assert.deepEqual(requests, []);

    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'sentier', requestId: 'clic-0002' }), 200);
    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'falaise', requestId: 'clic-0003', count: 5 }), 200);
    assert.equal(await post('/api/activity/expeditions/launch', 'jeton-alice', { tier: 'sommet', requestId: 'clic-0004', count: 10 }), 200);
    assert.deepEqual(requests, [
      { tier: 'sentier', requestId: 'clic-0002', count: 1 },
      { tier: 'falaise', requestId: 'clic-0003', count: 5 },
      { tier: 'sommet', requestId: 'clic-0004', count: 10 },
    ]);
  } finally {
    ActivityExpeditionsService.launch = original;
    close();
  }
});

test('ActivityShopService.summaryWith et buyWith exposent catégories, jauge 200 RC et mise à jour immédiate', async () => {
  let balance = 120;
  let spent = 40;
  const stock = { sentier: 1, falaise: 0, sommet: 0 };
  const resetAt = new Date('2026-12-20T23:00:00.000Z');

  const deps: ActivityShopDeps = {
    shop: {
      ...shopGateway,
      isOpen: async () => true,
      wallet: async () => ({
        balance,
        packBudget: { spent, remaining: PACK_WEEKLY_BUDGET - spent, limit: PACK_WEEKLY_BUDGET, resetAt },
      }),
      activeRentals: async () => [],
      activeCardTheme: async () => null,
      ownedCardThemes: async () => [],
      ownedSkinIds: async () => ['iron-man'],
      supportsGradient: () => true,
      purchase: async req => {
        const item = findItem(req.itemId)!;
        const qty = req.quantity ?? 1;
        const total = item.price * qty;
        balance -= total;
        spent += total;
        stock.sentier += qty;
        return {
          ok: true,
          replayed: false,
          item,
          quantity: qty,
          total,
          wallet: {
            balance,
            packBudget: { spent, remaining: PACK_WEEKLY_BUDGET - spent, limit: PACK_WEEKLY_BUDGET, resetAt },
          },
        };
      },
    },
    peakHunters: {
      ...peakHuntersGateway,
      packStock: async () => ({ ...stock }),
    },
    resolveGuild: async () => null,
    resolveMember: async () => null,
  };

  const summary = await ActivityShopService.summaryWith(deps, 'alice');
  assert.equal(summary.open, true);
  assert.deepEqual(summary.items.find(item => item.id === 'ascension-skin')?.ascensionSkin, { id: 'iron-man', owned: true });
  const astronaut = summary.items.find(item => item.id === 'ascension-skin-astronaute');
  assert.deepEqual(astronaut?.ascensionSkin, { id: 'astronaute', owned: false });
  assert.equal(astronaut?.price, 500);
  assert.equal(astronaut?.soon, false);
  assert.deepEqual(
    summary.categories.map(c => c.id),
    ['packs', 'cosmetics'],
  );
  assert.equal(summary.wallet.packBudget.limit, 200);
  assert.equal(summary.wallet.packBudget.spent, 40);
  assert.equal(summary.wallet.packBudget.remaining, 160);
  assert.equal(summary.wallet.packBudget.resetAt, resetAt.getTime());

  const bought = await ActivityShopService.buyWith(deps, 'alice', {
    itemId: 'pack-sentier',
    quantity: 2,
    requestId: 'buy-activity-01',
  });
  assert.equal(bought.ok, true);
  if (!bought.ok) return;
  assert.equal(bought.total, 30);
  assert.equal(bought.wallet.balance, 90);
  assert.equal(bought.wallet.packBudget.spent, 70);
  assert.equal(bought.packStock.sentier, 3);
});

test('boutique de l’Activity : packs, puis Peak Hunters retiré sans renvoi tant que le TCG est fermé, puis boosters', async () => {
  const deps = (packsRetired: boolean, tcgOpen = packsRetired): ActivityShopDeps => ({
    shop: {
      ...shopGateway,
      isOpen: async () => true,
      wallet: async () => ({ balance: 100, packBudget: { spent: 0, remaining: PACK_WEEKLY_BUDGET, limit: PACK_WEEKLY_BUDGET, resetAt: new Date('2026-12-20T23:00:00.000Z') } }),
      activeRentals: async () => [],
      activeCardTheme: async () => null,
      ownedCardThemes: async () => [],
      ownedSkinIds: async () => [],
      supportsGradient: () => true,
    },
    peakHunters: { ...peakHuntersGateway, packStock: async () => ({ sentier: 0, falaise: 0, sommet: 0 }) },
    packsRetired: async () => packsRetired,
    tcgOpen: async () => tcgOpen,
    resolveGuild: async () => null,
    resolveMember: async () => null,
  });

  const before = await ActivityShopService.summaryWith(deps(false), 'alice');
  assert.equal(before.packsReplacedByTcg, false);
  assert.ok(before.categories.some(category => category.id === 'packs'));
  assert.ok(before.items.some(item => item.packTier));

  const waiting = await ActivityShopService.summaryWith(deps(true, false), 'alice');
  assert.equal(waiting.packsReplacedByTcg, false, 'aucun renvoi vers des boosters encore fermés');
  assert.equal(waiting.categories.some(category => category.id === 'packs'), false);
  assert.equal(waiting.items.some(item => item.packTier), false);
  assert.ok(waiting.items.length > 0);

  const after = await ActivityShopService.summaryWith(deps(true), 'alice');
  assert.equal(after.packsReplacedByTcg, true);
  assert.equal(after.categories.some(category => category.id === 'packs'), false);
  assert.equal(after.items.some(item => item.packTier), false);

  const design2026 = after.items.find(item => item.id === 'card-theme-2026');
  assert.ok(design2026);
  assert.equal(design2026.price, 750);
  assert.deepEqual(design2026.forever, { themeId: '2026', owned: false });
});

test('ActivityExpeditionsService.summary et launch renvoient les tickets, l’état quotidien et le tirage', async () => {
  const everest = peakHuntersGateway.mountainById('Everest')!;
  const tickets = { sentier: 2, falaise: 1, sommet: 0 };

  const fakeGateway = {
    ...peakHuntersGateway,
    expeditionStatus: async () => ({
      tickets: { ...tickets },
      opened: { sentier: 4, falaise: 1, sommet: 0 },
      fragments: 10,
      fragmentsPerExpedition: 20,
      totalUnlocked: 15,
      totalMountains: 289,
      dailyMountain: {
        date: '2026-12-18',
        mountain: everest,
        owned: false,
        rewardClaimed: false,
        duplicateFragments: 20,
        voiceSecondsToday: 1800,
        unlockSecondsRequired: 3600,
      },
      activeRaid: null,
    }),
    launchExpedition: async (_userId: string, tier: 'sentier' | 'falaise' | 'sommet') => {
      tickets[tier] -= 1;
      return {
        ok: true as const,
        alreadyCommitted: false,
        tier,
        cards: [
          {
            mountainId: everest.id,
            mountain: everest,
            rarity: 'legendary' as const,
            isDuplicate: false,
            fragmentsGained: 0,
            expeditionsAwarded: 0,
            expeditionsSummary: '',
          },
        ],
        tickets: { ...tickets },
        fragments: 10,
        totalUnlocked: 16,
      };
    },
  };

  const summary = await ActivityExpeditionsService.summary('alice', fakeGateway);
  assert.equal(summary.dailyMountain?.id, 'Everest');
  assert.equal(summary.dailyMountain?.voiceSecondsToday, 1800);
  assert.equal(summary.tiers.find(t => t.id === 'sentier')?.tickets, 2);

  const launched = await ActivityExpeditionsService.launch('alice', { tier: 'sentier', requestId: 'exp-activity-01' }, fakeGateway);
  assert.equal(launched.ok, true);
  if (!launched.ok) return;
  assert.equal(launched.card.id, 'Everest');
  assert.equal(launched.card.isDuplicate, false);
  assert.equal(launched.tickets.sentier, 1);
  assert.equal(launched.totalUnlocked, 16);
});

test('frontière partagée : aucun import direct vers features/shop ou features/peak-hunters depuis les nouveaux fichiers Activity', () => {
  const files = [
    path.resolve(__dirname, '../../../features/activity/services/activity-shop.service.ts'),
    path.resolve(__dirname, '../../../features/activity/services/activity-expeditions.service.ts'),
    path.resolve(__dirname, './shop.endpoints.ts'),
    path.resolve(__dirname, './expeditions.endpoints.ts'),
  ];

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    assert.ok(!source.includes('features/shop'), `import interdit vers features/shop dans ${file}`);
    assert.ok(!source.includes('features/peak-hunters'), `import interdit vers features/peak-hunters dans ${file}`);
    assert.ok(!source.includes('../../shop/'), `import relatif interdit vers shop dans ${file}`);
    assert.ok(!source.includes('../../peak-hunters/'), `import relatif interdit vers peak-hunters dans ${file}`);
  }
});

test('peakHuntersGateway.expeditionStatus sépare la possession du sommet de la récompense quotidienne vocale', async () => {
  const everest = MountainService.getById('Everest')!;
  const origUserDoc = UserMountainsRepository.getByUserId;
  const origDaily = DailyMountainService.getOrLoadTodayMountain;
  const origRaid = RaidRepository.getActive;
  const origVoice = VoiceSessionService.getActiveSessionsSnapshot;

  try {
    DailyMountainService.pruneGrantedOtherThan('');
    UserMountainsRepository.getByUserId = async () =>
      ({
        userId: 'alice',
        unlockedMountains: [{ mountainId: everest.id, unlockedAt: new Date('2026-12-01T10:00:00Z'), rarity: 'legendary' }],
        sentierTickets: 0,
        falaiseTickets: 0,
        sommetTickets: 0,
        sentierOpened: 0,
        falaiseOpened: 0,
        sommetOpened: 0,
        fragments: 0,
      }) as never;
    DailyMountainService.getOrLoadTodayMountain = async () => ({ date: '2026-12-18', mountain: everest });
    RaidRepository.getActive = async () => null;
    VoiceSessionService.getActiveSessionsSnapshot = () => [
      {
        userId: 'alice',
        channelId: 'v1',
        sessionStartedAt: new Date(),
        activeSecondsSoFar: 2100,
        activeSecondsTodayParis: 2100,
      },
    ];

    const beforeGrant = await peakHuntersGateway.expeditionStatus('alice');
    assert.equal(beforeGrant.dailyMountain?.mountain.id, everest.id);
    assert.equal(beforeGrant.dailyMountain?.owned, true);
    assert.equal(beforeGrant.dailyMountain?.rewardClaimed, false);
    assert.equal(beforeGrant.dailyMountain?.duplicateFragments, 20);
    assert.equal(beforeGrant.dailyMountain?.voiceSecondsToday, 2100);

    DailyMountainService.markRewardGranted('alice', '2026-12-18');
    VoiceSessionService.getActiveSessionsSnapshot = () => [];

    const afterGrant = await peakHuntersGateway.expeditionStatus('alice');
    assert.equal(afterGrant.dailyMountain?.owned, true);
    assert.equal(afterGrant.dailyMountain?.rewardClaimed, true);
  } finally {
    DailyMountainService.pruneGrantedOtherThan('');
    UserMountainsRepository.getByUserId = origUserDoc;
    DailyMountainService.getOrLoadTodayMountain = origDaily;
    RaidRepository.getActive = origRaid;
    VoiceSessionService.getActiveSessionsSnapshot = origVoice;
  }
});
