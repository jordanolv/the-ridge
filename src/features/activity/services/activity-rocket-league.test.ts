import { test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  RlActivityGateway,
  RlGatewayAccessSettings,
  RlGatewayImage,
  RlGatewayPlaylistRank,
  RlGatewayPodium,
  RlGatewayRanksSnapshot,
  RlGatewayShopSnapshot,
  RlGatewayTournament,
} from '../../../shared/rocket-league/rl-activity.gateway';
import {
  ActivityRocketLeagueService,
  type ActivityGuildAccess,
  REGISTRATION_ERRORS,
} from './activity-rocket-league.service';

const NOW_S = 1_797_400_000;
const TID_1 = '675f00000000000000000001';
const TID_2 = '675f00000000000000000002';
const SNAP_ID = '675f000000000000000000aa';

function rank(
  playlist: 'duel' | 'doubles' | 'standard',
  tier: number,
  division: number,
  mmr: number,
  overrides: Partial<RlGatewayPlaylistRank> = {},
): RlGatewayPlaylistRank {
  const labels = { duel: ['Duel', '1v1'], doubles: ['Doubles', '2v2'], standard: ['Standard', '3v3'] } as const;
  return {
    playlist,
    label: labels[playlist][0],
    format: labels[playlist][1],
    tier,
    division,
    tierLabel: tier > 0 ? `Tier ${tier}` : 'Non classé',
    divisionLabel: tier > 0 && tier < 22 ? `Division ${division + 1}` : null,
    groupId: tier > 0 ? 'diamond' : null,
    color: tier > 0 ? '#4b8ef7' : '#8a94a3',
    mmr,
    winStreak: 0,
    matches: null,
    ...overrides,
  };
}

function createHarness() {
  let nowS = NOW_S;
  let primeEnabled = true;
  let accessSettings: RlGatewayAccessSettings = {
    tournamentsChannelId: 'chan-tournaments',
    shopChannelId: 'chan-shop',
    podiumChannelId: 'chan-podium',
    filters: { modes: [], teamSizes: [] },
  };
  let ranksSnapshot: RlGatewayRanksSnapshot = {
    status: 'ok',
    linkedCount: 12,
    myLink: { epicName: 'AliceRL' },
    myRanks: [rank('duel', 11, 1, 820), rank('doubles', 14, 2, 1140, { winStreak: 3 })],
    myTotals: { wins: 512, mvps: 190 },
    members: [
      ...Array.from({ length: 11 }, (_, i) => ({
        discordId: `top-${i + 1}`,
        epicName: `Top${String(i + 1).padStart(2, '0')}`,
        ranks: [rank('doubles', 17, 1, 1400 - i * 10)],
      })),
      {
        discordId: 'alice',
        epicName: 'AliceRL',
        ranks: [rank('duel', 11, 1, 820), rank('doubles', 14, 2, 1140)],
      },
    ],
  };
  let podium: RlGatewayPodium | null = {
    week: '2026-W50',
    fromS: NOW_S - 7 * 86400,
    toS: NOW_S - 86400,
    participants: 5,
    categories: [
      {
        category: 'wins',
        title: 'Les plus actifs',
        entries: [{ discordId: 'alice', epicName: 'AliceRL', value: 14, detail: null, reward: 15, alreadyRewarded: false }],
      },
      {
        category: 'mmr',
        title: 'Plus grosse montée',
        entries: [{ discordId: 'top-1', epicName: 'Top01', value: 82, detail: 'Doubles', reward: 30, alreadyRewarded: false }],
      },
      {
        category: 'mvp',
        title: 'Meilleur taux de MVP',
        entries: [{ discordId: 'alice', epicName: 'AliceRL', value: 62, detail: '8 MVP sur 13 victoires', reward: 0, alreadyRewarded: true }],
      },
    ],
  };
  let tournaments: RlGatewayTournament[] = [
    {
      id: TID_1,
      title: '2v2 Soccar',
      mode: 'Soccar',
      teamSize: 2,
      startTime: NOW_S + 1200,
      secondChanceTime: NOW_S + 2100,
      estimated: false,
      announcedAt: NOW_S - 600,
      announcementChannelId: 'chan-tournaments',
      announcementMessageId: 'msg-1',
      announcementDeleted: false,
      participants: ['top-1'],
      secondChanceParticipants: [],
    },
  ];
  let shop: RlGatewayShopSnapshot | null = {
    id: SNAP_ID,
    day: '2026-12-18',
    takenAtS: NOW_S - 1800,
    endsAtS: NOW_S + 3600,
    sections: [
      {
        index: 0,
        title: 'Boutique du jour',
        priceRange: '300 - 800 crédits',
        expirations: [
          { label: 'Expiration des objets à la une', endsAtS: NOW_S + 86400 },
          { label: 'Expiration des objets du jour', endsAtS: NOW_S + 3600 },
        ],
        items: [
          {
            index: 0,
            name: 'Fennec',
            unknownNameNote: null,
            kind: 'Carrosserie',
            rarity: 'Import',
            rarityLabel: 'Import',
            rarityColor: '#e44b4b',
            paint: 'Blanc Titane',
            paintHex: '#ffffff',
            extraItems: 0,
            priceText: '800',
            inCredits: true,
            featured: true,
            endDateS: NOW_S + 86400,
            durationLabel: '1 JOUR',
            hasImage: true,
          },
        ],
      },
    ],
  };
  const images = new Map<string, RlGatewayImage>([
    [`${SNAP_ID}:0:0`, { data: Buffer.from('img-bytes'), contentType: 'image/jpeg' }],
  ]);
  const guildMembers = new Set(['alice', 'bob']);
  const deniedChannels = new Map<string, Set<string>>();
  const syncedAnnouncements: string[] = [];
  const names = new Map([
    ['alice', 'Alice'],
    ['bob', 'Bob'],
    ['top-1', 'Lucas'],
  ]);

  const gateway: RlActivityGateway = {
    primeEnabled: () => primeEnabled,
    getAccessSettings: async () => accessSettings,
    loadRanks: async () => ranksSnapshot,
    loadLatestPodium: async () => podium,
    loadActiveTournaments: async (currentNowS) =>
      tournaments.filter((t) => t.startTime > currentNowS || (t.secondChanceTime !== null && t.secondChanceTime > currentNowS)),
    findTournament: async (id) => tournaments.find((t) => t.id === id) ?? null,
    registerTournament: async (id, userId, action) => {
      const tournament = tournaments.find((t) => t.id === id);
      if (!tournament) return { ok: false, reason: 'unknown' };
      if (action === 'leave') {
        if (Math.max(tournament.startTime, tournament.secondChanceTime ?? 0) <= nowS) return { ok: false, reason: 'closed' };
        tournament.participants = tournament.participants.filter((p) => p !== userId);
        tournament.secondChanceParticipants = tournament.secondChanceParticipants.filter((p) => p !== userId);
        return { ok: true, tournament: structuredClone(tournament) };
      }
      if (action === 'join') {
        if (tournament.startTime <= nowS) return { ok: false, reason: 'closed' };
        if (!tournament.participants.includes(userId)) tournament.participants.push(userId);
        return { ok: true, tournament: structuredClone(tournament) };
      }
      if (tournament.secondChanceTime === null) return { ok: false, reason: 'no-second-chance' };
      if (tournament.secondChanceTime <= nowS) return { ok: false, reason: 'second-chance-closed' };
      if (!tournament.secondChanceParticipants.includes(userId)) tournament.secondChanceParticipants.push(userId);
      return { ok: true, tournament: structuredClone(tournament) };
    },
    syncTournamentAnnouncement: async (id) => {
      syncedAnnouncements.push(id);
    },
    loadLatestShop: async () => shop,
    loadShopItemImage: async (snapshotId, sectionIndex, itemIndex) => images.get(`${snapshotId}:${sectionIndex}:${itemIndex}`) ?? null,
    displayNames: async (ids) => new Map(ids.flatMap((id) => (names.has(id) ? [[id, names.get(id)!]] : []))),
  };

  const access: ActivityGuildAccess = {
    isGuildMember: async (userId) => guildMembers.has(userId),
    canViewChannel: async (userId, channelId) => !(deniedChannels.get(userId)?.has(channelId) ?? false),
  };

  const service = new ActivityRocketLeagueService({
    gateway,
    access,
    now: () => new Date(nowS * 1000),
  });

  return {
    service,
    syncedAnnouncements,
    setNow: (value: number) => { nowS = value; },
    setPrimeEnabled: (value: boolean) => { primeEnabled = value; },
    setRanks: (next: RlGatewayRanksSnapshot) => { ranksSnapshot = next; },
    setPodium: (next: RlGatewayPodium | null) => { podium = next; },
    setTournaments: (next: RlGatewayTournament[]) => { tournaments = next; },
    setShop: (next: RlGatewayShopSnapshot | null) => { shop = next; },
    setAccessSettings: (next: RlGatewayAccessSettings) => { accessSettings = next; },
    denyChannel: (userId: string, channelId: string) => {
      const set = deniedChannels.get(userId) ?? new Set<string>();
      set.add(channelId);
      deniedChannels.set(userId, set);
    },
  };
}

test('membre lié : voit ses rangs, sa position au classement même hors top 10, le podium, les tournois et la boutique', async () => {
  const h = createHarness();
  const res = await h.service.summary('alice');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.data.me.linked, true);
  assert.equal(res.data.me.epicName, 'AliceRL');
  assert.equal(res.data.me.bestRank?.playlist, 'doubles');
  assert.deepEqual(res.data.me.totals, { wins: 512, mvps: 190 });

  const doubles = res.data.standings.find((s) => s.playlist === 'doubles')!;
  assert.equal(doubles.rows.length, 10);
  assert.equal(doubles.totalRanked, 12);
  assert.equal(doubles.me?.rank, 12);
  assert.equal(doubles.me?.discordId, 'alice');

  assert.equal(res.data.podium?.week, '2026-W50');
  assert.equal(res.data.podium?.categories[0].entries[0].valueLabel, '14 victoires');
  assert.equal(res.data.podium?.categories[1].entries[0].valueLabel, '+82 MMR');
  assert.equal(res.data.podium?.categories[2].entries[0].valueLabel, '62 % de MVP');

  assert.equal(res.data.tournaments.length, 1);
  assert.equal(res.data.tournaments[0].main.participants[0].name, 'Lucas');

  assert.equal(res.data.shop.status, 'ok');
  assert.deepEqual(
    res.data.shop.sections[0].expirations.map((e) => e.label),
    ['Expiration des objets à la une', 'Expiration des objets du jour'],
  );
  assert.equal(res.data.shop.sections[0].items[0].image, `/api/activity/rocket-league/shop/${SNAP_ID}/0/0/image`);
});

test('membre non lié : affichage propre sans erreur ni fausses stats', async () => {
  const h = createHarness();
  h.setRanks({
    status: 'ok',
    linkedCount: 1,
    myLink: null,
    myRanks: [],
    myTotals: null,
    members: [{ discordId: 'top-1', epicName: 'Top01', ranks: [rank('doubles', 15, 2, 1180)] }],
  });

  const res = await h.service.summary('bob');
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.me.linked, false);
  assert.equal(res.data.me.epicName, null);
  assert.deepEqual(res.data.me.ranks, []);
  assert.equal(res.data.me.totals, null);
  assert.equal(res.data.standings.find((s) => s.playlist === 'doubles')?.me, null);
});

test('Prime désactivé ou en panne : état dégradé propre, données en base toujours présentes', async () => {
  const h = createHarness();
  h.setPrimeEnabled(false);
  h.setRanks({
    status: 'disabled',
    linkedCount: 2,
    myLink: { epicName: 'AliceRL' },
    myRanks: [],
    myTotals: null,
    members: [],
  });

  const res = await h.service.summary('alice');
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.primeEnabled, false);
  assert.equal(res.data.ranksStatus, 'disabled');
  assert.equal(res.data.me.linked, true);
  assert.equal(res.data.me.epicName, 'AliceRL');
  assert.equal(res.data.podium?.week, '2026-W50');
  assert.equal(res.data.tournaments.length, 1);
  assert.equal(res.data.shop.status, 'ok');
});

test('droits et confidentialité : hors serveur refusé, salons restreints masqués', async () => {
  const h = createHarness();
  assert.deepEqual(await h.service.summary('outsider'), { ok: false, reason: 'forbidden' });
  assert.deepEqual(await h.service.register('outsider', TID_1, 'join'), {
    ok: false,
    reason: 'forbidden',
    message: REGISTRATION_ERRORS.forbidden,
  });

  h.denyChannel('bob', 'chan-tournaments');
  h.denyChannel('bob', 'chan-shop');
  h.denyChannel('bob', 'chan-podium');

  const res = await h.service.summary('bob');
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.tournamentsRestricted, true);
  assert.deepEqual(res.data.tournaments, []);
  assert.equal(res.data.podiumRestricted, true);
  assert.equal(res.data.podium, null);
  assert.equal(res.data.shop.status, 'restricted');
  assert.deepEqual(res.data.shop.sections, []);

  assert.deepEqual(await h.service.register('bob', TID_1, 'join'), {
    ok: false,
    reason: 'forbidden',
    message: REGISTRATION_ERRORS.forbidden,
  });
});

test('inscriptions tournoi synchronisées, idempotentes sur double-clic et résistantes aux IDs de test', async () => {
  const h = createHarness();
  assert.deepEqual(await h.service.register('alice', `test-${TID_1}`, 'join'), {
    ok: false,
    reason: 'unknown',
    message: REGISTRATION_ERRORS.unknown,
  });

  const [first, second] = await Promise.all([
    h.service.register('alice', TID_1, 'join'),
    h.service.register('alice', TID_1, 'join'),
  ]);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.deepEqual(second.tournament.main.participants.map((p) => p.id), ['top-1', 'alice']);
  assert.equal(h.syncedAnnouncements.length, 2);

  const left = await h.service.register('alice', TID_1, 'leave');
  assert.equal(left.ok, true);
  if (!left.ok) return;
  assert.equal(left.tournament.main.joined, false);
  assert.equal(left.tournament.canLeave, false);
});

test('compatibilité #189 : seconde chance et désinscription restent actives après disparition du message principal', async () => {
  const h = createHarness();
  h.setTournaments([
    {
      id: TID_1,
      title: '2v2 Soccar',
      mode: 'Soccar',
      teamSize: 2,
      startTime: NOW_S - 300,
      secondChanceTime: NOW_S + 600,
      estimated: false,
      announcedAt: NOW_S - 2100,
      announcementChannelId: 'chan-tournaments',
      announcementMessageId: 'msg-deleted',
      announcementDeleted: true,
      participants: ['top-1'],
      secondChanceParticipants: [],
    },
    {
      id: TID_2,
      title: '1v1 Hoops',
      mode: 'Hoops',
      teamSize: 1,
      startTime: NOW_S + 600,
      secondChanceTime: null,
      estimated: false,
      announcedAt: null,
      announcementChannelId: null,
      announcementMessageId: null,
      announcementDeleted: false,
      participants: [],
      secondChanceParticipants: [],
    },
  ]);

  const summary = await h.service.summary('alice');
  assert.equal(summary.ok, true);
  if (!summary.ok) return;
  assert.equal(summary.data.tournaments.length, 2);
  const first = summary.data.tournaments[0];
  assert.equal(first.announced, false);
  assert.equal(first.main.open, false);
  assert.equal(first.secondChance?.open, true);

  assert.deepEqual(await h.service.register('alice', TID_1, 'join'), {
    ok: false,
    reason: 'closed',
    message: REGISTRATION_ERRORS.closed,
  });

  const sc = await h.service.register('alice', TID_1, 'second');
  assert.equal(sc.ok, true);
  if (!sc.ok) return;
  assert.equal(sc.tournament.secondChance?.joined, true);
  assert.equal(sc.tournament.canLeave, true);

  assert.deepEqual(await h.service.register('alice', TID_2, 'second'), {
    ok: false,
    reason: 'no-second-chance',
    message: REGISTRATION_ERRORS['no-second-chance'],
  });

  h.setNow(NOW_S + 600);
  assert.deepEqual(await h.service.register('alice', TID_1, 'second'), {
    ok: false,
    reason: 'second-chance-closed',
    message: REGISTRATION_ERRORS['second-chance-closed'],
  });
  assert.deepEqual(await h.service.register('alice', TID_1, 'leave'), {
    ok: false,
    reason: 'closed',
    message: REGISTRATION_ERRORS.closed,
  });
});

test('boutique vide ou expirée : états dégradés explicites et contrôle des images', async () => {
  const h = createHarness();
  h.setShop(null);
  const empty = await h.service.summary('alice');
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.data.shop.status, 'empty');

  h.setShop({
    id: SNAP_ID,
    day: '2026-12-17',
    takenAtS: NOW_S - 90_000,
    endsAtS: NOW_S - 3600,
    sections: [
      {
        index: 0,
        title: 'Boutique du jour',
        priceRange: '500 crédits',
        expirations: [{ label: 'Expiration des objets du jour', endsAtS: NOW_S - 3600 }],
        items: [
          {
            index: 0,
            name: 'Octane',
            unknownNameNote: null,
            kind: 'Carrosserie',
            rarity: 'Import',
            rarityLabel: 'Import',
            rarityColor: '#e44b4b',
            paint: null,
            paintHex: null,
            extraItems: 0,
            priceText: '500',
            inCredits: true,
            featured: false,
            endDateS: NOW_S - 3600,
            durationLabel: null,
            hasImage: false,
          },
        ],
      },
    ],
  });
  const expired = await h.service.summary('alice');
  assert.equal(expired.ok, true);
  if (expired.ok) {
    assert.equal(expired.data.shop.status, 'expired');
    assert.equal(expired.data.shop.expired, true);
  }

  assert.ok(await h.service.shopItemImage(SNAP_ID, 0, 0));
  assert.equal(await h.service.shopItemImage('not-an-object-id', 0, 0), null);
  assert.equal(await h.service.shopItemImage(SNAP_ID, -1, 0), null);
  assert.equal(await h.service.shopItemImage(SNAP_ID, 0, 999), null);
});
