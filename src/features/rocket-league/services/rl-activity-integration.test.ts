import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, DiscordAPIError } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { rlHarness } from '../testing/rl-fakes';
import { rankHarness } from '../testing/rl-rank-fakes';
import type { StoredTournament } from '../rocket-league.types';
import { editTournamentAnnouncement } from './rl-discord.gateway';
import { rankMessage, leaderboardMessage, podiumMessage } from './rl-rank.views';
import { shopButtons } from './rl-shop.views';
import { tournamentComponents } from './rl-views';

const NOW = 1_797_400_000;

function storedTournament(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '675f00000000000000000001',
    key: 'k',
    startTime: NOW + 1800,
    title: '2v2 Soccar',
    mode: 'Soccar',
    teamSize: 2,
    secondChanceTime: NOW + 2700,
    estimated: false,
    participants: ['alice'],
    secondChanceParticipants: [],
    announcementChannelId: 'chan-rl',
    announcementMessageId: 'msg-rl',
    announcementRoleId: null,
    announcedAt: NOW,
    ...overrides,
  };
}

test('activitySnapshot réutilise le cache Prime : 1 lot de ranks et stats du seul membre demandeur', async () => {
  const h = rankHarness();
  h.prime.player('acc-alice', 'AliceRL', 45, 210, 88, 14);
  h.prime.player('acc-bob', 'BobRL', 35, 95, 22, 10);
  h.links.add('alice', 'acc-alice', null);
  h.links.add('bob', 'acc-bob', null);

  const first = await h.services.ranks.activitySnapshot('alice');
  assert.equal(first.status, 'ok');
  assert.equal(first.linkedCount, 2);
  assert.equal(first.myLink?.epicName, 'Epicalice');
  assert.deepEqual(first.myTotals, { wins: 210, mvps: 88 });
  assert.deepEqual(h.prime.calls, ['skills:2', 'stat:Wins', 'stat:MVPs']);

  const second = await h.services.ranks.activitySnapshot('alice');
  assert.equal(second.status, 'ok');
  assert.deepEqual(h.prime.calls, ['skills:2', 'stat:Wins', 'stat:MVPs']);

  const unlinked = await h.services.ranks.activitySnapshot('charlie');
  assert.equal(unlinked.status, 'ok');
  assert.equal(unlinked.myLink, null);
  assert.equal(unlinked.myTotals, null);
  assert.deepEqual(h.prime.calls, ['skills:2', 'stat:Wins', 'stat:MVPs']);
});

test('activitySnapshot sans jeton ou en panne Prime : dégrade proprement sans fuite du jeton', async () => {
  const disabled = rankHarness({ token: null });
  disabled.links.add('alice', 'acc-alice', null);
  const resDisabled = await disabled.services.ranks.activitySnapshot('alice');
  assert.equal(resDisabled.status, 'disabled');
  assert.equal(resDisabled.myLink?.epicName, 'Epicalice');
  assert.deepEqual(disabled.prime.calls, []);

  const failing = rankHarness({ token: 'super-secret-token' });
  failing.links.add('alice', 'acc-alice', null);
  failing.prime.failWith = new Error('Prime 503 with super-secret-token');
  const resFailed = await failing.services.ranks.activitySnapshot('alice');
  assert.equal(resFailed.status, 'unavailable');
  assert.equal(resFailed.myLink?.epicName, 'Epicalice');
  assert.equal(failing.logs.length, 1);
  assert.doesNotMatch(failing.logs[0].message, /super-secret-token/);
});

test('RlShopService.itemImage réutilise le cache ShopImages et ignore les index inconnus', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-18',
    takenAt: NOW,
    endsAt: NOW + 3600,
    sections: [
      {
        title: 'Boutique du jour',
        lines: [
          {
            name: 'Fennec',
            productId: 42,
            slot: 'Body',
            description: null,
            rarity: 'Import',
            paint: null,
            paintHex: null,
            paintId: 2,
            extraItems: 0,
            price: 800,
            currencyId: 13,
            imageUrl: null,
            endDate: NOW + 3600,
            featured: true,
          },
        ],
      },
    ],
  });

  const first = await h.services.shop.itemImage(snapshot.id, 0, 0);
  const second = await h.services.shop.itemImage(snapshot.id, 0, 0);
  assert.ok(first);
  assert.deepEqual(first, second);
  assert.deepEqual(h.prime.calls, ['GetProductThumbnail:42:2']);
  assert.equal(await h.services.shop.itemImage(snapshot.id, 0, 4), null);
});

test('editTournamentAnnouncement : édite en place, ne republie jamais un message supprimé (#189)', async () => {
  const edits: { messageId: string; payload: unknown }[] = [];
  const textChannel = {
    isThread: () => false,
    isSendable: () => true,
    messages: {
      edit: async (messageId: string, payload: unknown) => {
        edits.push({ messageId, payload });
      },
    },
  };

  const edited = await editTournamentAnnouncement(storedTournament(), async () => textChannel);
  assert.equal(edited, true);
  assert.equal(edits.length, 1);

  const skippedDeleted = await editTournamentAnnouncement(
    storedTournament({ announcementDeleted: true }),
    async () => {
      throw new Error('ne doit pas toucher Discord');
    },
  );
  assert.equal(skippedDeleted, false);

  const unexpectedErrors: unknown[] = [];
  const missingChannel = {
    isThread: () => false,
    isSendable: () => true,
    messages: {
      edit: async () => {
        throw new DiscordAPIError(
          { code: 10008, message: 'Unknown Message' },
          10008,
          404,
          'PATCH',
          '/channels/1/messages/2',
          { body: undefined, files: undefined },
        );
      },
    },
  };
  const missingResult = await editTournamentAnnouncement(storedTournament(), async () => missingChannel, (err) => {
    unexpectedErrors.push(err);
  });
  assert.equal(missingResult, false);
  assert.deepEqual(unexpectedErrors, []);
});

test('boutons contextuels Rocket League : discrets en salon texte, absents sur les tests', () => {
  const [, row] = tournamentComponents(storedTournament(), { includeActivityButton: true });
  const tournamentCustomIds = row.toJSON().components.map((c) => ('custom_id' in c ? c.custom_id : ''));
  assert.equal(tournamentCustomIds.length, 4);
  assert.equal(tournamentCustomIds[3], activityLaunchButtonId('rocket-league', { section: 'tournaments' }));

  const [, testRow] = tournamentComponents(storedTournament({ test: true }), { includeActivityButton: true });
  assert.equal(testRow.toJSON().components.length, 3);

  const shopRows = shopButtons(
    {
      snapshot: {
        id: '675f000000000000000000aa',
        day: '2026-12-18',
        takenAt: NOW,
        endsAt: NOW + 3600,
        sections: [{ title: 'Boutique du jour', lines: [] }],
      },
      sectionIndex: 0,
    },
    { includeActivityButton: true },
  );
  assert.equal(shopRows.length, 1);
  const shopButton = shopRows[0].toJSON().components[0];
  assert.equal(shopButton.type, ComponentType.Button);
  assert.equal('custom_id' in shopButton ? shopButton.custom_id : '', activityLaunchButtonId('rocket-league', { section: 'shop' }));

  const rankMsg = rankMessage(
    { member: { discordId: 'a', name: 'Alice', avatar: null }, epicName: 'AliceRL', ranks: [], totals: { wins: null, mvps: null } },
    null,
    true,
  );
  const rankCustomId = rankMsg.components?.[0].toJSON().components[0];
  assert.equal(
    rankCustomId && 'custom_id' in rankCustomId ? rankCustomId.custom_id : '',
    activityLaunchButtonId('rocket-league', { section: 'ranks' }),
  );

  const boardMsg = leaderboardMessage(0, [], null, true);
  assert.equal(boardMsg.components?.length, 1);

  const podMsg = podiumMessage(
    { podium: { week: '2026-W50', fromS: NOW - 86400, toS: NOW, participants: 1, categories: [] }, members: new Map(), test: false },
    null,
    true,
  );
  assert.equal(podMsg.components?.length, 1);

  const podTest = podiumMessage(
    { podium: { week: 'test-2026-W50', fromS: NOW - 86400, toS: NOW, participants: 1, categories: [] }, members: new Map(), test: true },
    null,
    true,
  );
  assert.equal(podTest.components, undefined);
});
