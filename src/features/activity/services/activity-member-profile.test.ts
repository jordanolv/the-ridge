import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ActivityUser, HomeSummary } from '../activity.types';
import type { LeaderboardsSummary } from '../profile.types';
import { ActivityMemberProfileService } from './activity-member-profile';

const VIEWER: ActivityUser = { id: '111111111111111111', username: 'alice', displayName: 'Alice' };
const ZOE: ActivityUser = { id: '222222222222222222', username: 'zoe', displayName: 'Zoé' };
const OUTSIDER = '333333333333333333';

const homeOf = (user: ActivityUser): HomeSummary => ({
  user,
  isAdmin: false,
  profile: {
    level: 12,
    xp: { current: 40, required: 100 },
    money: 9_999,
    streak: 5,
    weeklyPoints: 1_200,
    lastWeekPoints: 800,
    packBudget: { spent: 10, cap: 100, remaining: 90 },
  },
  peakHunters: {
    owned: 7,
    total: 50,
    byRarity: [{ id: 'rare', label: 'Rare', color: '#3498db', owned: 2, total: 10 }],
    packs: { sentier: 3, falaise: 1, sommet: 0 },
    expeditions: { sentier: 1, falaise: 0, sommet: 0 },
    fragments: 4,
    fragmentsPerExpedition: 10,
  },
  nextParty: null,
  actions: [],
  emptyState: null,
  latestVersion: '3.0.0',
  availableViews: ['home'],
});

const LEADERBOARDS: LeaderboardsSummary = {
  players: 42,
  boards: [{ id: 'streak', label: 'Série', unit: 'days', entries: [], me: { rank: 3, userId: ZOE.id, name: 'zoe', value: 5 } }],
};

function service() {
  const loaded: string[] = [];
  const members = new Map([VIEWER, ZOE].map(member => [member.id, member]));
  return {
    loaded,
    profiles: new ActivityMemberProfileService({
      members: { find: async id => members.get(id) ?? null },
      home: async member => {
        loaded.push(member.id);
        return homeOf(member);
      },
      leaderboards: async () => LEADERBOARDS,
    }),
  };
}

test('la fiche d’un autre membre montre niveau, série, collection et rangs, sans rien de privé', async () => {
  const { profiles } = service();
  const response = await profiles.summary(VIEWER, ZOE.id);
  assert.equal(response.notice, null);
  assert.deepEqual(response.member, {
    user: ZOE,
    level: { level: 12, xp: { current: 40, required: 100 } },
    streak: 5,
    collection: { owned: 7, total: 50, byRarity: [{ id: 'rare', label: 'Rare', color: '#3498db', owned: 2, total: 10 }] },
    ranks: { players: 42, entries: [{ id: 'streak', label: 'Série', unit: 'days', value: 5, rank: 3 }] },
  });
  const json = JSON.stringify(response);
  for (const secret of ['money', 'salary', 'birthday', 'packBudget', 'weeklyPoints', 'fragments']) assert.ok(!json.includes(secret), `${secret} exposé`);
});

test('membre absent, identifiant douteux ou lecteur hors serveur : fiche indisponible, rien de chargé', async () => {
  const { profiles, loaded } = service();
  for (const requested of [OUTSIDER, '../x', 42, undefined]) {
    assert.deepEqual(await profiles.summary(VIEWER, requested), { member: null, notice: 'member-unavailable' });
  }
  assert.deepEqual(await profiles.summary({ ...VIEWER, id: OUTSIDER }, ZOE.id), { member: null, notice: 'member-unavailable' });
  assert.deepEqual(loaded, []);
});
