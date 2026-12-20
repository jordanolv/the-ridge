import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDailyAvailable, type ActivitySignals } from '../../../shared/activity/activity-signals.service';
import type { ActivityUser, PartyCard } from '../activity.types';
import { buildHomeSummary } from './activity-home.service';

const ALICE: ActivityUser = { id: 'alice', username: 'alice', displayName: 'Alice' };

const ISOLATED_VIEWS = ['home', 'packs', 'parties', 'stats', 'collection', 'discover'] as const;
const ALL_GROUPED_VIEWS = [
  'home',
  'packs',
  'collection',
  'shop',
  'expeditions',
  'profile',
  'parties',
  'leaderboards',
  'inventory',
  'rocket-league',
  'discover',
] as const;

const SAMPLE_PARTY: PartyCard = {
  id: 'party-1',
  name: 'Soirée Mario Kart',
  game: 'Mario Kart 8 Deluxe',
  description: null,
  status: 'pending',
  startsAt: Date.UTC(2026, 11, 20, 20, 0),
  startedAt: null,
  endedAt: null,
  color: '#f472b6',
  image: null,
  maxSlots: 10,
  participants: [{ id: 'alice', name: 'Alice' }],
  attended: 0,
  joined: true,
  rewards: null,
};

function makeSignals(overrides: Partial<ActivitySignals> = {}): ActivitySignals {
  const base: ActivitySignals = {
    access: { inGuild: true, canViewChannel: () => true },
    features: {
      peakHunters: true,
      shop: true,
      parties: true,
      rocketLeague: true,
      challenges: true,
      miniGames: true,
      payroll: true,
    },
    commands: {
      daily: true,
      shop: true,
      expedition: true,
      peakHunters: true,
      rl: true,
      me: true,
    },
    user: {
      hasProfile: true,
      level: 12,
      xp: { current: 250, required: 500 },
      money: 420,
      streak: 5,
      weeklyPoints: 3600,
      lastWeekPoints: 2400,
      totalMsg: 120,
      voiceTime: 7200,
      partyParticipated: 3,
      dailyAvailable: false,
      totalDailies: 8,
      quizAnswered: 4,
      arcadePlayed: 6,
      hasCardTheme: false,
      hasActiveRental: false,
      packBudget: { spent: 40, cap: 200, remaining: 160 },
    },
    peakHunters: {
      owned: 25,
      total: 289,
      ownedIds: ['Everest'],
      byRarity: [
        { id: 'legendary', owned: 1, total: 18 },
        { id: 'epic', owned: 4, total: 44 },
        { id: 'rare', owned: 8, total: 83 },
        { id: 'common', owned: 12, total: 144 },
      ],
      packs: { sentier: 0, falaise: 0, sommet: 0 },
      expeditions: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 7,
      fragmentsPerExpedition: 20,
    },
    challenges: { active: [], userContributedBefore: false },
    enigme: { active: false, actionable: false, endsAt: null },
    quiz: { active: false, actionable: false, endsAt: null, themeCount: 0 },
    rocketLeague: { enabled: true, linked: true, epicName: 'AliceRL', imminentTournament: null },
    partyVisible: true,
  };

  return {
    ...base,
    ...overrides,
    access: { ...base.access, ...overrides.access },
    features: { ...base.features, ...overrides.features },
    commands: { ...base.commands, ...overrides.commands },
    user: { ...base.user, ...overrides.user },
    peakHunters: { ...base.peakHunters, ...overrides.peakHunters },
    challenges: { ...base.challenges, ...overrides.challenges },
    enigme: { ...base.enigme, ...overrides.enigme },
    quiz: { ...base.quiz, ...overrides.quiz },
    rocketLeague: { ...base.rocketLeague, ...overrides.rocketLeague },
  };
}

test('profil riche : priorise récompenses puis événements puis soirée et plafonne à 4 cartes', () => {
  const signals = makeSignals({
    user: { ...makeSignals().user, dailyAvailable: true },
    peakHunters: {
      ...makeSignals().peakHunters,
      packs: { sentier: 2, falaise: 1, sommet: 0 },
      expeditions: { sentier: 1, falaise: 0, sommet: 1 },
    },
    challenges: {
      active: [
        {
          id: 'ch-1',
          title: 'Relais Rocket League',
          currentTarget: 95,
          unit: 'km/h',
          streak: 6,
          rewardAmount: 25,
          needsProofToday: true,
        },
      ],
      userContributedBefore: true,
    },
    enigme: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 18, 0) },
    quiz: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 21, 0), themeCount: 4 },
    rocketLeague: {
      enabled: true,
      linked: false,
      epicName: null,
      imminentTournament: {
        id: 't-1',
        title: '2v2 Soccer',
        mode: '2v2',
        teamSize: 2,
        startsAt: Date.UTC(2026, 11, 18, 19, 0),
        joined: false,
      },
    },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: SAMPLE_PARTY,
    latestVersion: '1.14.1',
    registeredViews: ALL_GROUPED_VIEWS,
  });

  assert.equal(home.actions.length, 4);
  assert.deepEqual(
    home.actions.map(card => card.kind),
    ['daily', 'packs', 'expeditions', 'challenge'],
  );
  assert.deepEqual(
    home.actions.map(card => card.targetView),
    ['inventory', 'packs', 'expeditions', null],
  );
  assert.equal(home.emptyState, null);
});

test('événements du moment, soirée et carte discrète /rl lier s’ordonnent correctement', () => {
  const signals = makeSignals({
    enigme: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 18, 0) },
    quiz: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 21, 0), themeCount: 4 },
    rocketLeague: {
      enabled: true,
      linked: false,
      epicName: null,
      imminentTournament: null,
    },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: SAMPLE_PARTY,
    latestVersion: '1.14.1',
    registeredViews: ALL_GROUPED_VIEWS,
  });

  assert.deepEqual(
    home.actions.map(card => card.kind),
    ['enigme', 'quiz', 'party', 'rl-link'],
  );
  const rlLink = home.actions.find(card => card.kind === 'rl-link');
  assert.equal(rlLink?.category, 'setup');
  assert.equal(rlLink?.discordCommand, '/rl lier');
  assert.equal(rlLink?.targetView, 'rocket-league');
});

test('détection dynamique des vues : masque les vues sœurs absentes sur branche isolée', () => {
  const signals = makeSignals({
    user: { ...makeSignals().user, dailyAvailable: true },
    peakHunters: {
      ...makeSignals().peakHunters,
      packs: { sentier: 1, falaise: 0, sommet: 0 },
      expeditions: { sentier: 1, falaise: 0, sommet: 0 },
    },
    enigme: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 18, 0) },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: null,
    latestVersion: '1.14.1',
    registeredViews: ISOLATED_VIEWS,
  });

  const byKind = new Map(home.actions.map(card => [card.kind, card]));
  assert.equal(byKind.get('daily')?.targetView, null);
  assert.equal(byKind.get('daily')?.discordCommand, '/daily');
  assert.equal(byKind.get('packs')?.targetView, 'packs');
  assert.equal(byKind.get('expeditions')?.targetView, null);
  assert.equal(byKind.get('expeditions')?.discordCommand, '/expedition');
  assert.equal(byKind.get('enigme')?.targetView, null);
  for (const card of home.actions) {
    if (card.targetView) assert.ok(ISOLATED_VIEWS.includes(card.targetView as (typeof ISOLATED_VIEWS)[number]));
  }
});

test('nouveau membre sans donnée : état vide accueillant et utile', () => {
  const signals = makeSignals({
    user: {
      ...makeSignals().user,
      hasProfile: false,
      level: 0,
      money: 0,
      streak: 0,
      weeklyPoints: 0,
      lastWeekPoints: 0,
      totalMsg: 0,
      voiceTime: 0,
      partyParticipated: 0,
      dailyAvailable: false,
      totalDailies: 0,
      quizAnswered: 0,
      arcadePlayed: 0,
      packBudget: { spent: 0, cap: 200, remaining: 200 },
    },
    peakHunters: {
      ...makeSignals().peakHunters,
      owned: 0,
      ownedIds: [],
      packs: { sentier: 0, falaise: 0, sommet: 0 },
      expeditions: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 0,
    },
    rocketLeague: { enabled: false, linked: false, epicName: null, imminentTournament: null },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: null,
    latestVersion: '1.14.1',
    registeredViews: ISOLATED_VIEWS,
  });

  assert.equal(home.profile, null);
  assert.equal(home.emptyState?.variant, 'new-member');
  assert.ok((home.emptyState?.tips.length ?? 0) >= 2);
  assert.ok(home.emptyState?.tips.some(tip => tip.id === 'earn-rc'));
  assert.ok(home.emptyState?.tips.some(tip => tip.id === 'first-pack'));
});

test('membre à jour sans action urgente : état vide caught-up même avec carte discrète /rl lier', () => {
  const signals = makeSignals({
    rocketLeague: { enabled: true, linked: false, epicName: null, imminentTournament: null },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: null,
    latestVersion: '1.14.1',
    registeredViews: ISOLATED_VIEWS,
  });

  assert.deepEqual(
    home.actions.map(card => card.kind),
    ['rl-link'],
  );
  assert.equal(home.emptyState?.variant, 'caught-up');
  assert.ok(home.emptyState?.tips.some(tip => tip.id === 'pack-budget'));
});

test('permissions et confidentialité : membre hors serveur ou sans accès ne voit rien de restreint', () => {
  const deniedSignals = makeSignals({
    access: { inGuild: false, canViewChannel: () => false },
    features: {
      peakHunters: false,
      shop: false,
      parties: false,
      rocketLeague: false,
      challenges: false,
      miniGames: false,
      payroll: false,
    },
    commands: {
      daily: false,
      shop: false,
      expedition: false,
      peakHunters: false,
      rl: false,
      me: false,
    },
    partyVisible: false,
    rocketLeague: { enabled: false, linked: false, epicName: null, imminentTournament: null },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals: deniedSignals,
    nextParty: SAMPLE_PARTY,
    latestVersion: '1.14.1',
    registeredViews: ALL_GROUPED_VIEWS,
  });

  assert.equal(home.nextParty, null);
  assert.deepEqual(home.actions, []);
  assert.deepEqual(home.emptyState?.tips, []);
});

test('zéro spoiler énigme/quiz, zéro action admin, zéro mention TCG ou overlay', () => {
  const signals = makeSignals({
    enigme: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 18, 0) },
    quiz: { active: true, actionable: true, endsAt: Date.UTC(2026, 11, 18, 21, 0), themeCount: 4 },
  });

  const home = buildHomeSummary({
    user: ALICE,
    signals,
    nextParty: SAMPLE_PARTY,
    latestVersion: '1.14.1',
    registeredViews: ALL_GROUPED_VIEWS,
  });

  const serialized = JSON.stringify(home).toLowerCase();
  assert.doesNotMatch(serialized, /\btcg\b|overlay|\/admin|\/patchnote/);
  const enigmeCard = home.actions.find(card => card.kind === 'enigme');
  assert.ok(enigmeCard);
  assert.ok(!('answers' in enigmeCard));
  assert.ok(!('hint' in enigmeCard));
  assert.ok(!('solvers' in enigmeCard));
  assert.ok(!('durationMs' in enigmeCard));
});

test('isDailyAvailable respecte le changement de jour à minuit Europe/Paris', () => {
  const parisDay = new Date('2026-12-18T10:00:00+01:00');
  assert.equal(isDailyAvailable(null, parisDay), true);
  assert.equal(isDailyAvailable(new Date('2026-12-17T23:55:00+01:00'), parisDay), true);
  assert.equal(isDailyAvailable(new Date('2026-12-18T00:05:00+01:00'), parisDay), false);
});

test('sans vérification admin, l’accueil dit isAdmin: false ; la vérification serveur seule l’active', () => {
  const input = { user: ALICE, signals: makeSignals(), nextParty: null, latestVersion: null, registeredViews: ALL_GROUPED_VIEWS };
  assert.equal(buildHomeSummary(input).isAdmin, false);
  assert.equal(buildHomeSummary({ ...input, isAdmin: true }).isAdmin, true);
  assert.ok(!buildHomeSummary({ ...input, isAdmin: true }).availableViews.includes('admin'));
});
