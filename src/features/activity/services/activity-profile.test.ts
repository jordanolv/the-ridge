import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HomeSummary } from '../activity.types';
import type { LeaderboardsSummary } from '../profile.types';
import { birthdayOf, buildProfileSummary, type ProfileAccount, type ProfileSources } from './activity-profile';

/** Mercredi 16 décembre 2026, 10 h à Paris : la semaine a commencé le lundi 14. */
const NOW = new Date('2026-12-16T09:00:00Z');
const at = (iso: string) => new Date(iso);

const HOME: HomeSummary = {
  user: { id: 'alice', username: 'alice', displayName: 'Alice' },
  profile: { level: 12, xp: { current: 418, required: 2260 }, money: 1328, streak: 4, weeklyPoints: 5400, lastWeekPoints: 3000 },
  peakHunters: {
    owned: 3,
    total: 289,
    byRarity: [],
    packs: { sentier: 2, falaise: 0, sommet: 1 },
    expeditions: { sentier: 1, falaise: 0, sommet: 0 },
    fragments: 7,
    fragmentsPerExpedition: 20,
  },
  nextParty: null,
};

const ACCOUNT: ProfileAccount = {
  activityPoints: 5400.5,
  lastWeekActivityPoints: 3000,
  dailyStreak: 4,
  messageHistory: [
    { date: at('2026-12-13T20:00:00Z'), count: 50 },
    { date: at('2026-12-13T23:30:00Z'), count: 2 },
    { date: at('2026-12-15T12:00:00Z'), count: 9 },
    { date: at('2026-12-16T08:00:00Z'), count: 3 },
  ],
  voiceHistory: [
    { date: at('2026-12-12T20:00:00Z'), time: 7200 },
    { date: at('2026-12-14T20:00:00Z'), time: 1800.6 },
  ],
  birthDate: at('1998-12-20T00:00:00Z'),
};

const LEADERBOARDS: LeaderboardsSummary = {
  players: 64,
  boards: [
    { id: 'weekly', label: 'Semaine', unit: 'points', entries: [], me: { rank: 14, userId: 'alice', name: 'Alice', value: 5400 } },
    { id: 'streak', label: 'Série', unit: 'days', entries: [], me: null },
  ],
};

const sources = (overrides: Partial<ProfileSources> = {}): ProfileSources => ({
  home: HOME,
  account: ACCOUNT,
  salary: { lastPayslip: null, threshold: 1800, estimate: null },
  leaderboards: LEADERBOARDS,
  ...overrides,
});

test('la semaine part du lundi à Paris : messages et vocal d’avant ne comptent pas', () => {
  const { week } = buildProfileSummary(sources(), NOW);
  assert.deepEqual(week, { startedOn: '2026-12-14', points: 5401, lastWeekPoints: 3000, messages: 14, voiceSeconds: 1801 });
});

test('un lundi, la semaine ne compte que la journée en cours, minuit de Paris compris', () => {
  const { week } = buildProfileSummary(sources(), at('2026-12-14T07:00:00Z'));
  assert.equal(week?.startedOn, '2026-12-14');
  assert.equal(week?.messages, 2);
});

test('la série a commencé il y a « série − 1 » jours, comme sur /me', () => {
  assert.deepEqual(buildProfileSummary(sources(), NOW).streak, { days: 4, since: '2026-12-13' });
  assert.deepEqual(buildProfileSummary(sources({ account: { ...ACCOUNT, dailyStreak: 0 } }), NOW).streak, { days: 0, since: null });
});

test('anniversaire : jour et mois seulement, et le compte à rebours passe à l’année suivante', () => {
  assert.deepEqual(birthdayOf(at('1998-12-20T00:00:00Z'), NOW), { day: 20, month: 12, daysUntil: 4 });
  assert.deepEqual(birthdayOf(at('2001-12-16T00:00:00Z'), NOW), { day: 16, month: 12, daysUntil: 0 });
  assert.deepEqual(birthdayOf(at('2001-01-03T00:00:00Z'), NOW), { day: 3, month: 1, daysUntil: 18 });
  assert.equal(birthdayOf(null, NOW), null);
  assert.ok(!('year' in buildProfileSummary(sources(), NOW).birthday!));
});

test('dernier salaire et estimation repris tels quels, rangs absents quand le membre n’est pas classé', () => {
  const summary = buildProfileSummary(
    sources({
      salary: {
        lastPayslip: { userId: 'alice', weekKey: '2026-W51', paidAt: at('2026-12-14T00:00:05Z'), points: 4200.4, rank: 3, headcount: 18, base: 100, variable: 62, total: 162 },
        threshold: 1800,
        estimate: { estimate: 140, rank: 5, qualified: 20, points: 5400 },
      },
    }),
    NOW,
  );
  assert.deepEqual(summary.salary, {
    last: { paidAt: at('2026-12-14T00:00:05Z').getTime(), points: 4200, rank: 3, headcount: 18, base: 100, variable: 62, total: 162 },
    threshold: 1800,
    estimate: { amount: 140, rank: 5, qualified: 20 },
  });
  assert.deepEqual(summary.ranks, {
    players: 64,
    entries: [
      { id: 'weekly', label: 'Semaine', unit: 'points', value: 5400, rank: 14 },
      { id: 'streak', label: 'Série', unit: 'days', value: 0, rank: null },
    ],
  });
});

test('le profil reprend les chiffres de l’accueil (niveau, XP, solde, packs) sans les recalculer', () => {
  const summary = buildProfileSummary(sources(), NOW);
  assert.equal(summary.profile, HOME.profile);
  assert.equal(summary.peakHunters, HOME.peakHunters);
  assert.equal(summary.user, HOME.user);
});

test('membre sans compte : ni semaine, ni série, ni anniversaire', () => {
  const summary = buildProfileSummary(sources({ home: { ...HOME, profile: null }, account: null }), NOW);
  assert.equal(summary.week, null);
  assert.deepEqual(summary.streak, { days: 0, since: null });
  assert.equal(summary.birthday, null);
});
