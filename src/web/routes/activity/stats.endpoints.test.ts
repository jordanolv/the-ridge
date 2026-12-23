import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { StatsMembers, StatsSummary } from '../../../features/activity/activity.types';
import { mongoStatsSource, type StatsAccount } from '../../../features/activity/services/activity-stats.source';
import { BOT, fakeActivityClient, GUILD, MEMBER, realFetch, STRANGER, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import statsEndpoints from './stats.endpoints';

stubDiscordIdentity();
process.env.GUILD_ID = GUILD;

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

function account(name: string, recent: number, older: number, ancient: number): StatsAccount {
  return {
    name,
    totalMsg: 10_000,
    voiceTime: 90_000,
    dailyStreak: 4,
    activityPoints: 1_200,
    partyParticipated: 3,
    messageHistory: [
      { date: daysAgo(1), amount: recent },
      { date: daysAgo(12), amount: older },
      { date: daysAgo(60), amount: ancient },
    ],
    voiceHistory: [{ date: daysAgo(2), amount: 3_600 }],
    arcade: { bingo: { wins: 1, attempts: 28 } },
  };
}

const ACCOUNTS: Record<string, StatsAccount> = {
  alice: account('alice', 5, 20, 300),
  bob: account('bob', 50, 0, 0),
  [MEMBER]: account('Zoé', 7, 1, 0),
};

Object.assign(mongoStatsSource, {
  account: async (userId: string) => ACCOUNTS[userId] ?? null,
  countUsers: async () => Object.keys(ACCOUNTS).length,
  rankBy: async () => 1,
  topBy: async () => [],
  collectionSizes: async () => [],
  namesOf: async (userIds: string[]) => new Map(userIds.filter(id => ACCOUNTS[id]).map(id => [id, ACCOUNTS[id].name])),
  historyTotalsSince: async (history: 'messages' | 'voice', since: Date) =>
    Object.entries(ACCOUNTS)
      .map(([userId, a]) => ({
        userId,
        name: a.name,
        value: (history === 'messages' ? a.messageHistory : a.voiceHistory).filter(e => e.date >= since).reduce((sum, e) => sum + e.amount, 0),
      }))
      .filter(row => row.value > 0)
      .sort((a, b) => b.value - a.value),
} satisfies Partial<typeof mongoStatsSource>);

async function server() {
  const app = express();
  const router = express.Router();
  statsEndpoints(router, { client: fakeActivityClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const get = async <T>(path: string, token?: string, query: Record<string, string> = {}) => {
    const search = Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
    const response = await realFetch(`${base}${path}${search}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: response.status, body: (await response.json()) as T };
  };
  const stats = (token?: string, query?: Record<string, string>) => get<StatsSummary & { error?: string }>('/api/activity/stats', token, query);
  const members = (token?: string) => get<StatsMembers>('/api/activity/stats/members', token);
  return { stats, members, close: () => listening.close() };
}

const total = (summary: StatsSummary, id: string) => summary.totals.find(t => t.id === id)!;
const board = (summary: StatsSummary, id: string) => summary.leaderboards.find(b => b.id === id)!;

test('sans jeton Discord valide, ni stats ni liste de membres', async () => {
  const { stats, members, close } = await server();
  try {
    assert.equal((await stats()).status, 401);
    assert.equal((await stats('jeton-inconnu', { userId: MEMBER })).status, 401);
    assert.equal((await members()).status, 401);
  } finally {
    close();
  }
});

test('par défaut : ses propres stats sur 30 jours, colonnes par jour', async () => {
  const { stats, close } = await server();
  try {
    const { status, body } = await stats('jeton-alice');
    assert.equal(status, 200);
    assert.equal(body.period, '30d');
    assert.deepEqual(body.member, { id: 'alice', displayName: 'alice', avatarUrl: '/api/activity/avatar/alice', self: true });
    assert.equal(body.granularity, 'day');
    assert.equal(body.buckets.length, 30);
    assert.equal(body.messages.reduce((a, b) => a + b, 0), 25);
    assert.deepEqual(total(body, 'messages'), { id: 'messages', label: 'Messages', unit: 'messages', value: 25, rank: 2, scope: 'period' });
    assert.equal(total(body, 'voice').value, 3_600);
    assert.equal(total(body, 'streak').scope, 'current');
    assert.equal(total(body, 'parties').scope, 'lifetime');
    assert.equal(board(body, 'messages').scope, 'period');
    assert.deepEqual(board(body, 'messages').entries.map(e => [e.userId, e.value, e.rank]), [['bob', 50, 1], ['alice', 25, 2], [MEMBER, 8, 3]]);
    assert.equal(board(body, 'weekly').scope, 'current');
    assert.equal(board(body, 'mountains').scope, 'lifetime');
    assert.deepEqual(body.games.find(g => g.id === 'bingo'), { id: 'bingo', label: 'Bingo', emoji: '🎯', wins: 1, played: 28 });
  } finally {
    close();
  }
});

test('7 jours ne garde que la dernière semaine, « Tout » revient aux compteurs depuis toujours', async () => {
  const { stats, close } = await server();
  try {
    const week = (await stats('jeton-alice', { period: '7d' })).body;
    assert.equal(week.period, '7d');
    assert.equal(week.buckets.length, 7);
    assert.equal(total(week, 'messages').value, 5);
    assert.equal(total(week, 'messages').rank, 3);
    assert.deepEqual(board(week, 'messages').me, { rank: 3, userId: 'alice', name: 'alice', value: 5 });

    const all = (await stats('jeton-alice', { period: 'all' })).body;
    assert.equal(all.period, 'all');
    assert.equal(all.granularity, 'week');
    assert.equal(all.messages.reduce((a, b) => a + b, 0), 325);
    assert.deepEqual(total(all, 'messages'), { id: 'messages', label: 'Messages', unit: 'messages', value: 10_000, rank: 1, scope: 'lifetime' });
    assert.equal(board(all, 'voice').scope, 'lifetime');

    const unknown = await stats('jeton-alice', { period: '90d' });
    assert.equal(unknown.status, 400);
    assert.match(unknown.body.error ?? '', /Période inconnue/);
  } finally {
    close();
  }
});

test('les stats d’un autre membre du serveur, et rien de plus que ses stats publiques', async () => {
  const { stats, close } = await server();
  try {
    const { status, body } = await stats('jeton-alice', { userId: MEMBER, period: '7d' });
    assert.equal(status, 200);
    assert.deepEqual(body.member, { id: MEMBER, displayName: 'Zoé', avatarUrl: `/api/activity/avatar/${MEMBER}`, self: false });
    assert.equal(total(body, 'messages').value, 7);
    assert.deepEqual(board(body, 'messages').me, { rank: 2, userId: MEMBER, name: 'Zoé', value: 7 });
    assert.deepEqual(Object.keys(body).sort(), ['buckets', 'games', 'granularity', 'leaderboards', 'member', 'messages', 'period', 'players', 'totals', 'voice']);
  } finally {
    close();
  }
});

test('membre hors serveur, bot ou identifiant invalide : refus propre', async () => {
  const { stats, close } = await server();
  try {
    const stranger = await stats('jeton-alice', { userId: STRANGER });
    assert.equal(stranger.status, 404);
    assert.equal(stranger.body.error, 'Membre introuvable sur le serveur');
    assert.equal((await stats('jeton-alice', { userId: BOT })).status, 404);
    assert.equal((await stats('jeton-alice', { userId: 'pas-un-id' })).status, 400);
    assert.equal((await stats('jeton-intrus', { userId: MEMBER })).status, 403);
    assert.equal((await stats('jeton-intrus')).status, 200);
  } finally {
    close();
  }
});

test('la liste des membres : comptes du serveur seulement, sans bot ni donnée privée', async () => {
  const { members, close } = await server();
  try {
    const { status, body } = await members('jeton-alice');
    assert.equal(status, 200);
    assert.deepEqual(body.members, [
      { id: 'alice', displayName: 'Alice', avatarUrl: '/api/activity/avatar/alice' },
      { id: 'bob', displayName: 'Bob', avatarUrl: '/api/activity/avatar/bob' },
      { id: MEMBER, displayName: 'Zoé', avatarUrl: `/api/activity/avatar/${MEMBER}` },
    ]);
    assert.deepEqual((await members('jeton-intrus')).body, { members: [] });
  } finally {
    close();
  }
});
