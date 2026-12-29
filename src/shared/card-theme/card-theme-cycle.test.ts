import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from 'discord.js';
import { cardThemeAfterPurchase } from '../../features/shop/catalog';
import { equipInventoryTheme } from '../../features/activity/services/activity-inventory';
import { PROFILE_THEME_ITEM_ID, fakeInventoryFixture } from '../../features/activity/testing/inventory-fakes';
import { defaultTheme, listThemes } from '../../features/user/services/profile-card/engine/themes';
import type { TabTarget } from '../../features/user/services/profile-card/tabs';
import { viewerTheme } from '../../features/user/services/me-ui.service';
import { rlHarness } from '../../features/rocket-league/testing/rl-fakes';
import { rankHarness } from '../../features/rocket-league/testing/rl-rank-fakes';
import { RlRankCards } from '../../features/rocket-league/services/rl-rank.replies';
import { memberCardLook } from './member-card-look';

const lookup = { guild: null, client: { users: { fetch: async () => ({ displayName: 'Alice' }) } } as unknown as Client };
const EXPIRES_AT = new Date('2027-01-28T10:00:00Z');

function cycleFixture() {
  const inventory = fakeInventoryFixture({
    now: new Date('2026-12-29T10:00:00Z'),
    accounts: {
      alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
      bob: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: '2026', ownedCardThemes: ['2026'] },
    },
  });
  inventory.deps.listThemes = () => listThemes();
  inventory.deps.defaultThemeId = () => defaultTheme().id;

  const readCardTheme = async (userId: string) => inventory.accounts.get(userId)?.cardTheme ?? null;
  const cardLook = (userId: string) => memberCardLook(userId, readCardTheme);
  const rl = rlHarness({ cardLook });
  const ranks = rankHarness({ cardLook });
  ranks.prime.player('acc-alice', 'AliceRL', 45, 210, 88, 14);
  ranks.links.add('alice', 'acc-alice', null);

  const buyForever = (userId: string, themeId: string) => {
    const account = inventory.accounts.get(userId)!;
    account.ownedCardThemes = [...new Set([...(account.ownedCardThemes ?? []), themeId])];
  };

  const rent = (userId: string, variantId: string) => {
    const account = inventory.accounts.get(userId)!;
    inventory.rentals.push({ userId, itemId: PROFILE_THEME_ITEM_ID, variantId, expiresAt: EXPIRES_AT });
    account.cardTheme = cardThemeAfterPurchase(account.cardTheme, variantId, account.ownedCardThemes);
  };

  const target = (userId: string) =>
    ({ user: { id: userId }, member: null, account: { profil: { cardTheme: inventory.accounts.get(userId)?.cardTheme ?? undefined } } }) as unknown as TabTarget;

  const snapshot = rl.snapshots.save({
    day: '2026-12-29', takenAt: rl.clock.nowS, endsAt: null,
    sections: [{ title: 'Boutique du jour', lines: [] }],
  });

  const imagesSeenBy = async (userId: string) => {
    const cards = new RlRankCards(ranks.services);
    const imageOf = (result: Awaited<ReturnType<RlRankCards['rank']>>) =>
      result.status === 'ok' ? result.render(false).files[0]?.attachment?.toString() : null;
    const rendersBefore = rl.renderer.renders.length;
    await rl.services.shop.view((await snapshot).id, 0, userId);
    return {
      meOwn: (await viewerTheme(target(userId), userId, readCardTheme)).look,
      meOther: (await viewerTheme(target('charlie'), userId, readCardTheme)).look,
      rank: imageOf(await cards.rank(lookup, 'alice', userId)),
      leaderboard: imageOf(await cards.leaderboard(userId)),
      shop: rl.renderer.renders.slice(rendersBefore).map(render => render.look),
    };
  };

  return { inventory, buyForever, rent, imagesSeenBy };
}

test('sans design équipé, toutes les images de commandes sont en 2027 et le design gratuit s’appelle 2027', async () => {
  const { imagesSeenBy } = cycleFixture();
  assert.equal(defaultTheme().label, '2027');
  assert.deepEqual(await imagesSeenBy('alice'), {
    meOwn: '2027', meOther: '2027', rank: 'rank:2027', leaderboard: 'leaderboard:2027', shop: ['2027'],
  });
});

test('cycle du design 2026 acheté à vie : acheter n’équipe pas, équiper bascule tout, déséquiper revient aussitôt à 2027, rééquiper reste gratuit', async () => {
  const { inventory, buyForever, rent, imagesSeenBy } = cycleFixture();

  buyForever('alice', '2026');
  assert.equal(inventory.accounts.get('alice')?.cardTheme, null);
  assert.deepEqual(await imagesSeenBy('alice'), {
    meOwn: '2027', meOther: '2027', rank: 'rank:2027', leaderboard: 'leaderboard:2027', shop: ['2027'],
  });

  assert.deepEqual(await equipInventoryTheme('alice', '2026', inventory.deps), { ok: true, activeThemeId: '2026' });
  assert.deepEqual(await imagesSeenBy('alice'), {
    meOwn: '2026', meOther: '2026', rank: 'rank:2026', leaderboard: 'leaderboard:2026', shop: ['2026'],
  });

  assert.deepEqual(await equipInventoryTheme('alice', 'classique', inventory.deps), { ok: true, activeThemeId: 'classique' });
  assert.equal(inventory.accounts.get('alice')?.cardTheme, null);
  assert.deepEqual(await imagesSeenBy('alice'), {
    meOwn: '2027', meOther: '2027', rank: 'rank:2027', leaderboard: 'leaderboard:2027', shop: [],
  });

  assert.deepEqual(await equipInventoryTheme('alice', '2026', inventory.deps), { ok: true, activeThemeId: '2026' });
  assert.equal((await imagesSeenBy('alice')).shop.length, 0, 'la vitrine 2026 déjà rendue est reprise de son cache');
});

test('le cycle d’un membre ne touche ni le design équipé ni les droits des autres, et une location ne fait jamais perdre le 2026', async () => {
  const { inventory, buyForever, rent, imagesSeenBy } = cycleFixture();

  buyForever('alice', '2026');
  await equipInventoryTheme('alice', '2026', inventory.deps);
  await equipInventoryTheme('alice', 'classique', inventory.deps);
  assert.equal(inventory.accounts.get('bob')?.cardTheme, '2026');
  assert.equal((await imagesSeenBy('bob')).rank, 'rank:2026');

  rent('bob', 'aurore');
  assert.equal(inventory.accounts.get('bob')?.cardTheme, '2026', 'louer un autre design ne retire pas le 2026 acheté à vie');
  inventory.rentals.length = 0;
  assert.deepEqual(await equipInventoryTheme('bob', '2026', inventory.deps), { ok: true, activeThemeId: '2026' });
  assert.equal((await imagesSeenBy('bob')).rank, 'rank:2026', 'la fin d’une location ne touche pas au droit à vie');
});
