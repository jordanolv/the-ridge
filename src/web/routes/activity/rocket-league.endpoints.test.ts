import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import type { RlActivityGateway } from '../../../shared/rocket-league/rl-activity.gateway';
import { ActivityRocketLeagueService } from '../../../features/activity/services/activity-rocket-league.service';
import { registerRocketLeagueEndpoints } from './rocket-league.endpoints';

stubDiscordIdentity();

const NOW_S = 1_797_400_000;
const TID = '675f00000000000000000001';
const SNAP = '675f000000000000000000aa';

async function startServer() {
  const participants: string[] = [];
  const gateway: RlActivityGateway = {
    primeEnabled: () => true,
    getAccessSettings: async () => ({
      tournamentsChannelId: 'chan-t',
      shopChannelId: null,
      podiumChannelId: null,
      filters: { modes: [], teamSizes: [] },
    }),
    loadRanks: async (viewerId) => ({
      status: 'ok',
      linkedCount: 1,
      myLink: viewerId === 'alice' ? { epicName: 'AliceRL' } : null,
      myRanks: [],
      myTotals: null,
      members: [],
    }),
    loadLatestPodium: async () => null,
    loadActiveTournaments: async () => [
      {
        id: TID,
        title: '2v2 Soccar',
        mode: 'Soccar',
        teamSize: 2,
        startTime: NOW_S + 1200,
        secondChanceTime: null,
        estimated: false,
        announcedAt: null,
        announcementChannelId: null,
        announcementMessageId: null,
        announcementDeleted: false,
        participants: [...participants],
        secondChanceParticipants: [],
      },
    ],
    findTournament: async (id) =>
      id === TID
        ? {
          id: TID,
          title: '2v2 Soccar',
          mode: 'Soccar',
          teamSize: 2,
          startTime: NOW_S + 1200,
          secondChanceTime: null,
          estimated: false,
          announcedAt: null,
          announcementChannelId: null,
          announcementMessageId: null,
          announcementDeleted: false,
          participants: [...participants],
          secondChanceParticipants: [],
        }
        : null,
    registerTournament: async (id, userId, action) => {
      if (id !== TID) return { ok: false, reason: 'unknown' };
      if (action === 'second') return { ok: false, reason: 'no-second-chance' };
      if (action === 'join' && !participants.includes(userId)) participants.push(userId);
      if (action === 'leave') {
        const index = participants.indexOf(userId);
        if (index !== -1) participants.splice(index, 1);
      }
      return {
        ok: true,
        tournament: {
          id: TID,
          title: '2v2 Soccar',
          mode: 'Soccar',
          teamSize: 2,
          startTime: NOW_S + 1200,
          secondChanceTime: null,
          estimated: false,
          announcedAt: null,
          announcementChannelId: null,
          announcementMessageId: null,
          announcementDeleted: false,
          participants: [...participants],
          secondChanceParticipants: [],
        },
      };
    },
    syncTournamentAnnouncement: async () => {},
    loadLatestShop: async () => null,
    loadShopItemImage: async (snapshotId, section, item) =>
      snapshotId === SNAP && section === 0 && item === 0
        ? { data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), contentType: 'image/png' }
        : null,
    displayNames: async (ids) => new Map(ids.map((id) => [id, id.toUpperCase()])),
  };

  const service = new ActivityRocketLeagueService({
    gateway,
    access: {
      isGuildMember: async (userId) => userId !== 'eve',
      canViewChannel: async (userId) => userId === 'alice',
    },
    now: () => new Date(NOW_S * 1000),
  });

  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerRocketLeagueEndpoints(router, () => service);
  app.use(router);

  const listening = app.listen(0);
  await new Promise((resolve) => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;

  return {
    base,
    close: () => listening.close(),
  };
}

test('GET /api/activity/rocket-league : 401 sans jeton, 403 hors serveur, 200 privé pour membre', async () => {
  const { base, close } = await startServer();
  try {
    const anon = await realFetch(`${base}/api/activity/rocket-league`);
    assert.equal(anon.status, 401);

    const outsider = await realFetch(`${base}/api/activity/rocket-league`, {
      headers: { Authorization: 'Bearer jeton-eve' },
    });
    assert.equal(outsider.status, 403);
    assert.equal(outsider.headers.get('cache-control'), 'private, no-store');

    const ok = await realFetch(`${base}/api/activity/rocket-league`, {
      headers: { Authorization: 'Bearer jeton-alice' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'private, no-store');
    const body = (await ok.json()) as { me: { linked: boolean; epicName: string } };
    assert.equal(body.me.linked, true);
    assert.equal(body.me.epicName, 'AliceRL');
  } finally {
    close();
  }
});

test('POST /api/activity/rocket-league/tournaments/:id/registration : contrôle jeton, droits, validation et id du jeton', async () => {
  const { base, close } = await startServer();
  try {
    const post = (token: string | null, id: string, body: unknown) =>
      realFetch(`${base}/api/activity/rocket-league/tournaments/${id}/registration`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });

    assert.equal((await post(null, TID, { action: 'join' })).status, 401);
    assert.equal((await post('jeton-alice', TID, { action: 'hack' })).status, 400);
    assert.equal((await post('jeton-bob', TID, { action: 'join' })).status, 403);
    assert.equal((await post('jeton-alice', 'test-' + TID, { action: 'join' })).status, 404);
    assert.equal((await post('jeton-alice', TID, { action: 'second' })).status, 409);

    const joined = await post('jeton-alice', TID, { action: 'join', userId: 'bob' });
    assert.equal(joined.status, 200);
    assert.equal(joined.headers.get('cache-control'), 'private, no-store');
    const joinedBody = (await joined.json()) as { ok: boolean; tournament: { main: { participants: { id: string }[] } } };
    assert.equal(joinedBody.ok, true);
    assert.deepEqual(joinedBody.tournament.main.participants.map((p) => p.id), ['alice']);
  } finally {
    close();
  }
});

test('GET /api/activity/rocket-league/shop/:snapshotId/:section/:item/image : sert les images connues et renvoie 404 sinon', async () => {
  const { base, close } = await startServer();
  try {
    const ok = await realFetch(`${base}/api/activity/rocket-league/shop/${SNAP}/0/0/image`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/png');
    assert.equal(ok.headers.get('cache-control'), 'public, max-age=3600');

    const missing = await realFetch(`${base}/api/activity/rocket-league/shop/${SNAP}/0/5/image`);
    assert.equal(missing.status, 404);

    const badId = await realFetch(`${base}/api/activity/rocket-league/shop/invalide/0/0/image`);
    assert.equal(badId.status, 404);
  } finally {
    close();
  }
});
