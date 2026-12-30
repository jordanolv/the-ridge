import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActivitySignals } from '../../../shared/activity/activity-signals.service';
import { loadPatchnotes, type Patchnote } from '../../../shared/patchnotes/patchnotes.service';
import { withoutTcgTeaser } from '../../../shared/patchnotes/testing/tcg-teaser';
import { buildChangelogSummary } from './activity-changelog.service';

const FIXTURE_PATCHNOTES: Patchnote[] = [
  {
    version: '1.13.1',
    timestamp: 1797526800,
    sections: [
      {
        type: 'update',
        blocks: [{ title: 'Rocket League', items: ['Annonce à T-30.'] }],
      },
    ],
  },
  {
    version: '1.14.0',
    timestamp: 1797534000,
    sections: [
      {
        type: 'new',
        blocks: [{ title: 'Ranks Rocket League', items: ['**/rl lier** relie ton compte Epic.'] }],
      },
    ],
  },
  {
    version: '1.14.1',
    timestamp: 1797537600,
    sections: [
      {
        type: 'fix',
        blocks: [{ title: 'Tournois', items: ['Une ligne par session.'] }],
      },
    ],
  },
];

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

function baseSignals(overrides: Partial<ActivitySignals> = {}): ActivitySignals {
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
      level: 20,
      xp: { current: 100, required: 600 },
      money: 800,
      streak: 4,
      weeklyPoints: 5000,
      lastWeekPoints: 3000,
      totalMsg: 90,
      voiceTime: 3600,
      partyParticipated: 2,
      dailyAvailable: false,
      totalDailies: 5,
      quizAnswered: 3,
      arcadePlayed: 2,
      hasCardTheme: true,
      hasActiveRental: false,
      packBudget: { spent: 50, cap: 200, remaining: 150 },
    },
    peakHunters: {
      owned: 15,
      total: 289,
      ownedIds: ['Everest'],
      byRarity: [
        { id: 'legendary', owned: 1, total: 18 },
        { id: 'epic', owned: 2, total: 44 },
        { id: 'rare', owned: 4, total: 83 },
        { id: 'common', owned: 8, total: 144 },
      ],
      packs: { sentier: 1, falaise: 0, sommet: 0 },
      expeditions: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 5,
      fragmentsPerExpedition: 20,
    },
    challenges: { active: [], userContributedBefore: true },
    enigme: { active: false, actionable: false, endsAt: null },
    quiz: { active: false, actionable: false, endsAt: null, themeCount: 0 },
    rocketLeague: { enabled: true, linked: true, epicName: 'GrimpeurRL', imminentTournament: null },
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
    rocketLeague: { ...base.rocketLeague, ...overrides.rocketLeague },
  };
}

test('parité stricte avec le service partagé de patchnotes (dernière version + historique inversé)', async () => {
  const loaded = await loadPatchnotes();
  assert.ok(loaded.length >= 2);

  const fromReal = buildChangelogSummary({
    patchnotes: loaded,
    signals: baseSignals(),
    nextParty: null,
    registeredViews: ALL_GROUPED_VIEWS,
  });

  const expectedLatest = loaded[loaded.length - 1];
  assert.equal(fromReal.latestVersion, expectedLatest.version);
  assert.deepEqual(fromReal.latest, expectedLatest);
  assert.equal(fromReal.history.length, loaded.length - 1);
  assert.equal(fromReal.history[0]?.version, loaded[loaded.length - 2].version);
  assert.equal(fromReal.history[fromReal.history.length - 1]?.version, loaded[0].version);

  const fromFixture = buildChangelogSummary({
    patchnotes: FIXTURE_PATCHNOTES,
    signals: baseSignals(),
    nextParty: null,
    registeredViews: ALL_GROUPED_VIEWS,
  });
  assert.equal(fromFixture.latestVersion, '1.14.1');
  assert.deepEqual(
    fromFixture.history.map(entry => entry.version),
    ['1.14.0', '1.13.1'],
  );
});

test('guide interactif : calcule Actif vs À découvrir depuis les données réelles du membre', async () => {
  const loaded = await loadPatchnotes();
  const activeChangelog = buildChangelogSummary({
    patchnotes: loaded,
    signals: baseSignals(),
    nextParty: null,
    registeredViews: ALL_GROUPED_VIEWS,
  });

  assert.equal(activeChangelog.guide.length, 7);
  assert.ok(activeChangelog.guide.every(item => item.status === 'active'));
  assert.deepEqual(
    activeChangelog.guide.map(item => [item.id, item.targetView]),
    [
      ['peak-hunters', 'collection'],
      ['shop-expeditions', 'shop'],
      ['parties', 'parties'],
      ['rocket-league', 'rocket-league'],
      ['challenges', null],
      ['mini-games', null],
      ['profile-payroll', 'profile'],
    ],
  );

  const newcomerSignals = baseSignals({
    user: {
      ...baseSignals().user,
      hasProfile: false,
      level: 0,
      weeklyPoints: 0,
      lastWeekPoints: 0,
      totalMsg: 0,
      voiceTime: 0,
      partyParticipated: 0,
      quizAnswered: 0,
      arcadePlayed: 0,
      hasCardTheme: false,
      hasActiveRental: false,
      packBudget: { spent: 0, cap: 200, remaining: 200 },
    },
    peakHunters: {
      ...baseSignals().peakHunters,
      owned: 0,
      ownedIds: [],
      packs: { sentier: 0, falaise: 0, sommet: 0 },
      expeditions: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 0,
    },
    challenges: { active: [], userContributedBefore: false },
    rocketLeague: { enabled: true, linked: false, epicName: null, imminentTournament: null },
  });

  const newcomerChangelog = buildChangelogSummary({
    patchnotes: loaded,
    signals: newcomerSignals,
    nextParty: null,
    registeredViews: ISOLATED_VIEWS,
  });

  assert.ok(newcomerChangelog.guide.every(item => item.status === 'discover'));
  assert.deepEqual(
    newcomerChangelog.guide.map(item => [item.id, item.targetView]),
    [
      ['peak-hunters', 'collection'],
      ['shop-expeditions', null],
      ['parties', 'parties'],
      ['rocket-league', null],
      ['challenges', null],
      ['mini-games', null],
      ['profile-payroll', 'stats'],
    ],
  );
});

test('filtrage strict selon fonctionnalités actives et permissions, zéro TCG hors teaser validé / overlay / admin', async () => {
  const loaded = withoutTcgTeaser(await loadPatchnotes());
  const restricted = buildChangelogSummary({
    patchnotes: loaded,
    signals: baseSignals({
      features: {
        peakHunters: true,
        shop: false,
        parties: false,
        rocketLeague: false,
        challenges: false,
        miniGames: false,
        payroll: false,
      },
      commands: {
        daily: true,
        shop: false,
        expedition: false,
        peakHunters: true,
        rl: false,
        me: true,
      },
    }),
    nextParty: null,
    registeredViews: ISOLATED_VIEWS,
  });

  assert.deepEqual(
    restricted.guide.map(item => item.id),
    ['peak-hunters', 'profile-payroll'],
  );
  assert.equal(restricted.guide[1]?.title, 'Profil & Activité');

  const outsider = buildChangelogSummary({
    patchnotes: loaded,
    signals: baseSignals({ access: { inGuild: false, canViewChannel: () => false } }),
    nextParty: null,
    registeredViews: ALL_GROUPED_VIEWS,
  });
  assert.deepEqual(outsider.guide, []);

  const serialized = JSON.stringify(restricted).toLowerCase();
  assert.doesNotMatch(serialized, /\btcg\b|overlay|\/admin|\/patchnote/);
});
