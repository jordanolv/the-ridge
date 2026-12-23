import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from 'express';
import { fakeActivityClient } from '../../../features/activity/testing/activity-fakes';
import { registerActivityEndpoints } from './activity-endpoints';

test('chaque fichier `*.endpoints.ts` branche ses routes, celles d’avant le découpage comprises', () => {
  const router = Router();
  registerActivityEndpoints(router, { client: fakeActivityClient });
  const routes = router.stack
    .filter(layer => layer.route)
    .map(layer => `${Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods).join(',')} ${layer.route!.path}`)
    .sort();

  assert.deepEqual(routes, [
    'get /api/activity/changelog',
    'get /api/activity/collection',
    'get /api/activity/daily',
    'get /api/activity/expeditions',
    'get /api/activity/home',
    'get /api/activity/inventory',
    'get /api/activity/inventory/themes/:id/preview',
    'get /api/activity/launch-context',
    'get /api/activity/leaderboards',
    'get /api/activity/members/:id/profile',
    'get /api/activity/mountains/:id/image',
    'get /api/activity/packs',
    'get /api/activity/parties',
    'get /api/activity/parties/:id/image',
    'get /api/activity/profile',
    'get /api/activity/rocket-league',
    'get /api/activity/rocket-league/shop/:snapshotId/:section/:item/image',
    'get /api/activity/shop',
    'get /api/activity/stats',
    'get /api/activity/stats/members',
    'get /api/activity/tcg',
    'get /api/activity/tcg/album',
    'get /api/activity/tcg/trades',
    'get /api/tcg/assets/:id',
    'post /api/activity/daily/claim',
    'post /api/activity/expeditions/launch',
    'post /api/activity/inventory/color-role',
    'post /api/activity/inventory/theme',
    'post /api/activity/packs/open',
    'post /api/activity/packs/openings/:openingId/revealed',
    'post /api/activity/parties/:id/:action',
    'post /api/activity/rocket-league/tournaments/:id/registration',
    'post /api/activity/shop/buy',
    'post /api/activity/tcg/boosters/buy',
    'post /api/activity/tcg/boosters/open',
    'post /api/activity/tcg/duplicates/recycle',
    'post /api/activity/tcg/openings/:openingId/revealed',
    'post /api/activity/tcg/trades',
    'post /api/activity/tcg/trades/:tradeId/:action',
    'post /api/activity/tcg/weekly/claim',
  ]);
});
