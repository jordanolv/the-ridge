import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from 'express';
import { fakeActivityClient } from '../../../features/activity/testing/activity-fakes';
import { registerActivityEndpoints, requireActivityMember } from './activity-endpoints';

test('chaque fichier `*.endpoints.ts` branche ses routes, celles d’avant le découpage comprises', () => {
  const router = Router();
  registerActivityEndpoints(router, { client: fakeActivityClient });
  const routes = router.stack
    .filter(layer => layer.route)
    .map(layer => `${Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods).join(',')} ${layer.route!.path}`)
    .sort();

  assert.deepEqual(routes, [
    'delete /api/activity/photos',
    'get /api/activity/arena/:discipline',
    'get /api/activity/arena/:discipline/matches/:id',
    'get /api/activity/arena/:discipline/spotlight',
    'get /api/activity/ascension/leaderboard',
    'get /api/activity/ascension/menu',
    'get /api/activity/changelog',
    'get /api/activity/collection',
    'get /api/activity/daily',
    'get /api/activity/expeditions',
    'get /api/activity/home',
    'get /api/activity/inventory',
    'get /api/activity/inventory/themes/:id/preview',
    'get /api/activity/kickoff',
    'get /api/activity/kickoff/matches/:id',
    'get /api/activity/kickoff/spotlight',
    'get /api/activity/launch-context',
    'get /api/activity/leaderboards',
    'get /api/activity/me',
    'get /api/activity/members/:id/profile',
    'get /api/activity/mountains/:id/image',
    'get /api/activity/packs',
    'get /api/activity/parties',
    'get /api/activity/parties/:id/image',
    'get /api/activity/photos',
    'get /api/activity/photos/:slot/file',
    'get /api/activity/photos/review',
    'get /api/activity/photos/review/:userId',
    'get /api/activity/photos/review/:userId/files/:slot',
    'get /api/activity/profile',
    'get /api/activity/rocket-league',
    'get /api/activity/rocket-league/shop/:snapshotId/:section/:item/image',
    'get /api/activity/shop',
    'get /api/activity/stats',
    'get /api/activity/stats/members',
    'get /api/activity/tcg',
    'get /api/activity/tcg/album',
    'get /api/activity/tcg/trades',
    'get /api/activity/tcg/trades/pending',
    'get /api/tcg/assets/:id',
    'post /api/activity/arena/:discipline/conceal',
    'post /api/activity/arena/:discipline/registration',
    'post /api/activity/arena/:discipline/reveal',
    'post /api/activity/ascension/character',
    'post /api/activity/ascension/finish',
    'post /api/activity/ascension/start',
    'post /api/activity/daily/claim',
    'post /api/activity/expeditions/launch',
    'post /api/activity/inventory/color-role',
    'post /api/activity/inventory/layout',
    'post /api/activity/inventory/theme',
    'post /api/activity/kickoff/conceal',
    'post /api/activity/kickoff/registration',
    'post /api/activity/kickoff/reveal',
    'post /api/activity/me/bio',
    'post /api/activity/packs/open',
    'post /api/activity/packs/openings/:openingId/revealed',
    'post /api/activity/parties/:id/:action',
    'post /api/activity/photos/review/:userId/decision',
    'post /api/activity/rocket-league/tournaments/:id/registration',
    'post /api/activity/shop/buy',
    'post /api/activity/tcg/boosters/buy',
    'post /api/activity/tcg/boosters/open',
    'post /api/activity/tcg/duplicates/recycle',
    'post /api/activity/tcg/openings/:openingId/revealed',
    'post /api/activity/tcg/trades',
    'post /api/activity/tcg/trades/:tradeId/:action',
    'post /api/activity/tcg/weekly/claim',
    'put /api/activity/arena/:discipline/profile',
    'put /api/activity/arena/:discipline/spoiler',
    'put /api/activity/kickoff/profile',
    'put /api/activity/kickoff/spoiler',
    'put /api/activity/photos/:slot',
  ]);
});

test('les routes joueur refusent un compte qui n’est plus sur le serveur', async () => {
  const members = { find: async (id: string) => (id === 'member' ? { id, username: id, displayName: id } : null) };
  const guard = requireActivityMember(members);
  const call = async (userId: string | null) => {
    const res = {
      locals: userId ? { activityUser: { id: userId } } : {},
      statusCode: 200,
      status(code: number) { this.statusCode = code; return this; },
      json() { return this; },
    };
    let passed = false;
    await guard({} as never, res as never, () => { passed = true; });
    return passed ? 'next' : res.statusCode;
  };
  assert.equal(await call('member'), 'next');
  assert.equal(await call('gone'), 403);
  assert.equal(await call(null), 401);
});
