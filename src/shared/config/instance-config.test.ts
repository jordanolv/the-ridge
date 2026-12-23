import assert from 'node:assert/strict';
import express from 'express';
import { afterEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { isFeatureDirectoryEnabled } from '../../bot/handlers/feature';
import { activityViews, allActivityViews } from '../../features/activity/activity-view-catalog';
import { parseLaunchButtonId } from '../../features/activity/activity-views';
import { activityPanel } from '../../features/activity/services/activity-panel.view';
import { isActivityAdmin } from '../../features/activity/services/activity-admin-access.runtime';
import { buildHomeSummary } from '../../features/activity/services/activity-home.service';
import { buildChangelogSummary } from '../../features/activity/services/activity-changelog.service';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../features/activity/testing/activity-fakes';
import { highlightsHarness, rlMember, rlRank } from '../../features/highlights/testing/highlight-fakes';
import { activeRefugeActionKeys, activeRefugeSections } from '../../features/refuge/refuge-panel.catalog';
import { defaultRefugeSettings } from '../../features/refuge/services/refuge-config.rules';
import { contextualButtons } from '../../features/refuge/services/refuge-contextual-buttons';
import { panelRows, refugePanel } from '../../features/refuge/services/refuge-panel.view';
import { planDiscordRefugeSetup } from '../../features/refuge/services/refuge-setup.planner';
import { guildSnapshot, refugeConfig } from '../../features/refuge/testing/refuge-setup-fakes';
import { RocketLeagueCron } from '../../features/rocket-league/cron/rl.cron';
import type { ActivityConfig } from '../../features/activity/activity.types';
import activityRoute from '../../web/routes/activity.route';
import rocketLeagueRoute from '../../web/routes/rocket-league.route';
import type { ActivitySignals } from '../activity/activity-signals.service';

const ENV_KEYS = [
  'BOT_BRAND_NAME',
  'BOT_DISPLAY_NAME',
  'REFUGE_DEFAULT_NAME',
  'CURRENCY_NAME',
  'CURRENCY_SYMBOL',
  'FEATURE_ROCKET_LEAGUE',
  'DISCORD_CLIENT_ID',
  'DISCORD_CLIENT_SECRET',
  'MAPBOX_TOKEN',
  'GUILD_ID',
  'OWNER_DISCORD_ID',
  'OWNER_ID',
  'ADMIN_USER_IDS',
  'PRIME_API_TOKEN',
] as const;

const savedEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

async function withApp(configure: (app: express.Express) => void, run: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = express();
  app.use(express.json());
  configure(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

function minimalSignals(): ActivitySignals {
  return {
    access: { inGuild: true, canViewChannel: () => true },
    features: {
      peakHunters: true,
      shop: true,
      parties: false,
      rocketLeague: false,
      challenges: false,
      miniGames: false,
      payroll: false,
    },
    commands: { daily: true, shop: true, expedition: false, peakHunters: true, rl: false, me: true },
    user: {
      hasProfile: true,
      level: 1,
      xp: { current: 0, required: 100 },
      money: 50,
      streak: 0,
      weeklyPoints: 0,
      lastWeekPoints: 0,
      totalMsg: 0,
      voiceTime: 0,
      partyParticipated: 0,
      dailyAvailable: true,
      totalDailies: 0,
      quizAnswered: 0,
      arcadePlayed: 0,
      hasCardTheme: false,
      hasActiveRental: false,
      packBudget: { spent: 0, cap: 200, remaining: 200 },
    },
    peakHunters: {
      owned: 0,
      total: 289,
      ownedIds: [],
      byRarity: [],
      packs: { sentier: 0, falaise: 0, sommet: 0 },
      expeditions: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 0,
      fragmentsPerExpedition: 20,
    },
    challenges: { active: [], userContributedBefore: false },
    enigme: { active: false, actionable: false, endsAt: null },
    quiz: { active: false, actionable: false, endsAt: null, themeCount: 0 },
    rocketLeague: { enabled: false, linked: false, epicName: null, imminentTournament: null },
    partyVisible: false,
  };
}

test('GET /api/activity/config expose le branding et les feature flags au runtime sans exiger DISCORD_CLIENT_SECRET', async () => {
  delete process.env.DISCORD_CLIENT_SECRET;
  process.env.DISCORD_CLIENT_ID = 'app-test-id';
  process.env.BOT_BRAND_NAME = 'La Citadelle';
  process.env.BOT_DISPLAY_NAME = 'CitiBot';
  process.env.REFUGE_DEFAULT_NAME = 'La Taverne';
  process.env.CURRENCY_NAME = 'Pièces';
  process.env.CURRENCY_SYMBOL = 'PO';
  process.env.FEATURE_ROCKET_LEAGUE = 'false';

  await withApp(
    app => app.use(activityRoute(fakeActivityClient)),
    async baseUrl => {
      const res = await realFetch(`${baseUrl}/api/activity/config`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as ActivityConfig;
      assert.equal(body.clientId, 'app-test-id');
      assert.deepEqual(body.branding, {
        brandName: 'La Citadelle',
        displayName: 'CitiBot',
        refugeDefaultName: 'La Taverne',
        currencyName: 'Pièces',
        currencySymbol: 'PO',
      });
      assert.deepEqual(body.features, { rocketLeague: false });
    },
  );
});

test('FEATURE_ROCKET_LEAGUE=false coupe le chargement de la feature, les crons, la vue Activity et les routes RL', async () => {
  process.env.FEATURE_ROCKET_LEAGUE = 'false';
  delete process.env.PRIME_API_TOKEN;

  assert.equal(isFeatureDirectoryEnabled('rocket-league'), false);
  assert.equal(isFeatureDirectoryEnabled('peak-hunters'), true);

  const cron = new RocketLeagueCron();
  assert.doesNotThrow(() => cron.start());
  cron.stop();

  const pubViews = activityViews();
  const allViews = allActivityViews();
  assert.ok(!pubViews.some(v => v.id === 'rocket-league'));
  assert.ok(!allViews.some(v => v.id === 'rocket-league'));
  assert.equal(parseLaunchButtonId('activity:open:rocket-league', pubViews), null);

  const panelJson = JSON.stringify(activityPanel(pubViews).toJSON());
  assert.ok(!panelJson.includes('activity:open:rocket-league'));

  stubDiscordIdentity();
  await withApp(
    app => {
      app.use(activityRoute(fakeActivityClient));
      app.use(
        rocketLeagueRoute({
          channels: { listForumPosts: async () => [], createForumPost: async () => ({ id: '1', name: 'x', archived: false }) },
          overview: async () => { throw new Error('should not run'); },
          settings: { load: async () => { throw new Error('should not run'); }, update: async () => null },
          tournaments: () => { throw new Error('should not run'); },
          ranks: () => { throw new Error('should not run'); },
        }),
      );
    },
    async baseUrl => {
      const rlRes = await realFetch(`${baseUrl}/api/activity/rocket-league`, {
        headers: { Authorization: 'Bearer jeton-alice' },
      });
      assert.equal(rlRes.status, 404);

      const regRes = await realFetch(`${baseUrl}/api/activity/rocket-league/tournaments/t1/registration`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jeton-alice', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join' }),
      });
      assert.equal(regRes.status, 404);
    },
  );
});

test('FEATURE_ROCKET_LEAGUE=false et branding custom adaptent Le Refuge, les highlights et le setup planner', async () => {
  process.env.FEATURE_ROCKET_LEAGUE = 'false';
  process.env.BOT_BRAND_NAME = 'Base Nova';
  process.env.REFUGE_DEFAULT_NAME = 'Le Hub';

  const settings = defaultRefugeSettings();
  assert.equal(settings.title, '🏔️ Le Hub');
  assert.match(settings.description, /Tout Base Nova à portée de clic/);
  assert.equal(settings.sections.find(s => s.id === 'rocket-league')?.enabled, false);
  assert.equal(settings.actions['rl-rank'].enabled, false);
  assert.equal(settings.actions['rl-leaderboard'].enabled, false);
  assert.equal(settings.actions['rl-tournaments'].enabled, false);
  assert.equal(settings.highlights.rlRankUpEnabled, false);

  assert.ok(!activeRefugeSections().some(s => s.id === 'rocket-league'));
  assert.ok(!activeRefugeActionKeys().includes('rl-rank'));

  const rows = panelRows(settings);
  assert.ok(!rows.some(r => r.section.id === 'rocket-league'));
  const panelJson = JSON.stringify(refugePanel(settings).toJSON());
  assert.ok(panelJson.includes('Ouvrir Base Nova'));
  assert.ok(!panelJson.includes('rl-rank'));

  const profileButtons = contextualButtons('profile', settings, { inThread: false });
  assert.ok(profileButtons.some(b => b.label === 'Ouvrir Base Nova'));
  assert.deepEqual(contextualButtons('rl-rank', settings, { inThread: false }), []);

  const planResult = planDiscordRefugeSetup({
    guild: guildSnapshot([]),
    config: refugeConfig(),
    configuredChannels: {},
    options: { renameActivity: false, forceConfig: false },
  });
  assert.equal(planResult.ok, true);
  if (planResult.ok) {
    assert.ok(planResult.plan.steps.some(step => step.kind === 'create-category' && step.name === '🏔️ BASE NOVA'));
    assert.ok(planResult.plan.steps.some(step => step.kind === 'create-text-channel' && step.key === 'refuge' && step.name === '🧭・le-hub'));
    assert.ok(!planResult.plan.config.some(decision => decision.field === 'rocketLeagueChannelId'));
  }

  const harness = highlightsHarness();
  const count = await harness.service.rlRanksObserved('guild-1', [rlMember('u1', rlRank(16))]);
  assert.equal(count, 0);
  assert.equal(harness.publisher.published.length, 0);
});

test('HomeSummary et ChangelogSummary reflètent le branding et la monnaie configurés', () => {
  process.env.BOT_BRAND_NAME = 'Base Nova';
  process.env.CURRENCY_NAME = 'Étoiles';
  process.env.CURRENCY_SYMBOL = 'ET';

  const signals = minimalSignals();
  const home = buildHomeSummary({
    user: { id: 'u1', username: 'alice', displayName: 'Alice' },
    signals,
    nextParty: null,
    latestVersion: null,
    registeredViews: ['home', 'shop', 'discover'],
  });
  const dailyAction = home.actions.find(action => action.id === 'daily');
  assert.ok(dailyAction?.subtitle.includes('Étoiles'));
  assert.ok(home.emptyState?.description.includes('Base Nova'));
  assert.ok(home.emptyState?.tips.some(tip => tip.title.includes('Étoiles')));

  const changelog = buildChangelogSummary({
    patchnotes: [],
    signals,
    nextParty: null,
    registeredViews: ['home', 'shop', 'discover'],
  });
  const shopGuide = changelog.guide.find(item => item.id === 'shop-expeditions');
  assert.ok(shopGuide?.summary.includes('Étoiles'));
  assert.ok(shopGuide?.statusDetail.includes('ET'));
});

test('isActivityAdmin accepte OWNER_ID en plus de OWNER_DISCORD_ID', async () => {
  delete process.env.OWNER_DISCORD_ID;
  delete process.env.ADMIN_USER_IDS;
  process.env.GUILD_ID = '111111111111111111';
  process.env.OWNER_ID = '999999999999999999';

  const fakeClient = {
    guilds: {
      cache: new Map([
        [
          '111111111111111111',
          {
            members: {
              fetch: async (id: string) => (id === '999999999999999999' ? { permissions: { has: () => false } } : null),
            },
          },
        ],
      ]),
    },
  };

  assert.equal(await isActivityAdmin(fakeClient as any, '999999999999999999'), true);
  assert.equal(await isActivityAdmin(fakeClient as any, '888888888888888888'), false);
});
