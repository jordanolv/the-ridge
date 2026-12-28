import { createChallengeServices } from '../../../../../features/challenges/services/challenge.services';
import { ChristmasGiftClaimService } from '../../../../../features/christmas-gift/services/christmas-gift-claim.service';
import { ChristmasGiftMessageService } from '../../../../../features/christmas-gift/services/christmas-gift-message.service';
import { christmasGiftMessage } from '../../../../../features/christmas-gift/services/christmas-gift.views';
import {
  FakeChristmasGiftGrants,
  FakeGiftChannelMessages,
  MemoryChristmasGiftClaims,
  MemoryChristmasGiftMessages,
} from '../../../../../features/christmas-gift/testing/christmas-gift-fakes';
import { FakeDiscord, FakeWallet, MemoryChallenges, MemoryProofs } from '../../../../../features/challenges/testing/challenge-fakes';
import { GamesHubCleanupService } from '../../../../../features/games-hub/services/games-hub-cleanup.service';
import { GamesHubConfigService } from '../../../../../features/games-hub/services/games-hub-config.service';
import { GamesHubPanelService } from '../../../../../features/games-hub/services/games-hub-panel.service';
import {
  FakeHubChannel,
  FakePanelMessages as FakeHubPanelMessages,
  HUB_CHANNEL,
  MemoryGamesHubStore,
  OTHER_CHANNEL,
  samplePanelData,
} from '../../../../../features/games-hub/testing/games-hub-fakes';
import { fakeTcgAdminServices } from '../../../../../features/tcg/testing/tcg-fakes';
import { RefugeConfigService } from '../../../../../features/refuge/services/refuge-config.service';
import { RefugePanelService } from '../../../../../features/refuge/services/refuge-panel.service';
import { refugePanel } from '../../../../../features/refuge/services/refuge-panel.view';
import { CHANNEL_A, CHANNEL_B, CHANNEL_RL, FakePanelMessages, MemoryRefugeStore } from '../../../../../features/refuge/testing/refuge-fakes';
import {
  ARCADE_GAME_KEYS,
  type ActivityRolesView,
  type AdminArcadeView,
  type AdminChatGamingView,
  type AdminFeaturesConfigView,
  type AdminGameForumView,
  type AdminPartyView,
  type AdminPeakHuntersView,
  type AdminPersonalityTestView,
  type AdminQuizView,
  type AdminVoiceView,
  type ArcadeGameKey,
  type EconomyOverviewView,
  type PayrollConfigView,
} from '../../../../admin/admin-parity.types';
import type { RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../admin/admin-sections.types';
import type { ActivityAdminServices } from '../activity-admin-services';
import { fakeQuizReportsService, quizReportsWorld } from '../../../../../features/quiz/testing/quiz-reports-fakes';

export const FAKE_GUILD_ID = '111111111111111111';
const BINGO_HISTORY = { wonGames: 0, unwonGamesBound: 0, unwonSince: '2026-08-31' };
export const FAKE_ROLE = '888888888888888888';
export const FAKE_VOICE = '777777777777777777';

export function fakeRocketLeagueSettings(): RocketLeagueSettingsView {
  return {
    enabled: true,
    channelId: CHANNEL_A,
    roleId: FAKE_ROLE,
    modes: ['Soccar'],
    teamSizes: [2, 3],
    shopEnabled: true,
    shopChannelId: CHANNEL_B,
    shopPostTime: '21:05',
    podiumEnabled: true,
    podiumChannelId: CHANNEL_B,
    podiumMinWins: 5,
    podiumRewards: { wins: [30, 20, 10], mmr: [30, 20, 10], mvp: [30, 20, 10] },
    rankRolesEnabled: false,
    rankRoles: [],
  };
}

function fakeRocketLeagueOverview(tokenConfigured: () => boolean): RocketLeagueOverview {
  return {
    tokenConfigured: tokenConfigured(),
    channels: { reminders: null, shop: null, podium: null },
    ranks: { linked: 2, groups: [{ id: 'gold', label: 'Or', color: '#f5c542' }], roles: { syncedAt: null, changed: 0, problem: null }, lastPodium: null },
    lastSync: null,
    syncTimes: ['06:00', '18:00'],
    nextSync: new Date('2026-12-21T05:00:00Z').toISOString(),
    upcoming: [],
    knownModes: ['Soccar', 'Hoops'],
    teamSizes: [1, 2, 3, 4],
  };
}

export interface FakeAdminServicesOptions {
  tokenConfigured?: () => boolean;
}

export function fakeActivityAdminServices({ tokenConfigured = () => !!process.env.PRIME_API_TOKEN }: FakeAdminServicesOptions = {}): ActivityAdminServices {
  const refugeStore = new MemoryRefugeStore();
  const refugeConfig = new RefugeConfigService(refugeStore, { rocketLeagueChannelId: async () => CHANNEL_RL });
  const refugePanels = new RefugePanelService({ config: refugeConfig, messages: new FakePanelMessages(), render: settings => refugePanel(settings) });

  const giftClaims = new ChristmasGiftClaimService({
    claims: new MemoryChristmasGiftClaims(),
    grants: new FakeChristmasGiftGrants(),
    announce: async () => {},
    onAnnounceError: async () => {},
    clock: () => new Date('2026-12-21T11:00:00Z'),
  });
  const giftMessages = new ChristmasGiftMessageService({
    store: new MemoryChristmasGiftMessages(),
    messages: new FakeGiftChannelMessages(),
    refugeChannelId: async () => CHANNEL_A,
    data: async () => ({ window: giftClaims.window(), openings: 0 }),
    render: christmasGiftMessage,
  });

  const hubConfig = new GamesHubConfigService(new MemoryGamesHubStore());
  const hubPanels = new GamesHubPanelService({
    config: hubConfig,
    messages: new FakeHubPanelMessages(),
    cleanup: new GamesHubCleanupService(new FakeHubChannel()),
    persistentMessages: async () => [],
    data: async () => samplePanelData(),
  });

  const challenges = createChallengeServices({
    challenges: new MemoryChallenges(),
    proofs: new MemoryProofs(),
    discord: new FakeDiscord(),
    wallet: new FakeWallet(),
    log: async () => {},
    now: () => new Date('2026-12-14T11:00:00Z'),
  });

  let rlSettings = fakeRocketLeagueSettings();
  let payroll: PayrollConfigView = { enabled: true, budgetPerActive: 150, smicPercent: 30, qualificationThreshold: 1800 };
  let roles: ActivityRolesView = {
    enabled: true,
    activeThresholdPercent: 10,
    regularThresholdPercent: 60,
    roleIds: { podium: FAKE_ROLE, active: null, regular: null, inactive: null },
    roles: { podium: 'Rocket', active: null, regular: null, inactive: null },
  };
  let quiz: AdminQuizView = {
    active: true,
    activeUntil: new Date('2026-12-20T21:00:00Z').toISOString(),
    participants: 3,
    answered: 2,
    questions: [
      {
        id: 'q-1',
        theme: 'Montagne',
        subtheme: 'Alpes',
        question: 'Point culminant des Alpes ?',
        choices: ['Mont Blanc', 'Cervin', 'Mont Rose'],
        answer: 0,
        image: null,
        picks: 3,
        answered: 2,
        correct: 2,
      },
    ],
  };
  let arcade: AdminArcadeView = {
    enabled: true,
    games: ARCADE_GAME_KEYS.map((key) => ({ key, enabled: true, totalGames: 4 })),
    schedule: {
      days: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'],
      games: { '2026-12-14': 'bingo', '2026-12-15': 'justePrix', '2026-12-16': 'avalanche', '2026-12-17': 'enigme' },
    },
    bingo: { active: false, nextSpawnAt: null, guessCount: 0, cooldownSeconds: 300, maxCooldownSeconds: 3600 },
    justePrix: { active: false, endsAt: null, nextSpawnAt: null, guessCount: 0 },
    avalanche: { active: false, registrationEndsAt: null, playerCount: 0, eliminatedCount: 0 },
    enigme: { active: false, type: null, endsAt: null, nextSpawnAt: null, solverCount: 0, attemptCount: 0 },
  };
  let forum: AdminGameForumView = {
    hubChannelId: null,
    hubChannelName: null,
    forumChannelId: '444444444444444444',
    forumName: 'jeux',
    quizThreadName: '❓ Quiz',
    bingoThreadName: '🎯 Bingo',
    arcadeThreadName: '🕹️ Arcade',
    justePrixThreadName: '💰 Juste Prix',
    avalancheThreadName: '🏔️ Avalanche',
    enigmeThreadName: '🧩 Énigme',
    announceChannelId: CHANNEL_B,
    announceChannelName: 'commandes',
    scheduleChannelId: CHANNEL_B,
    scheduleChannelName: 'commandes',
    pingRoleNames: { quiz: 'Quiz', bingo: 'Bingo', justePrix: 'JP', avalanche: 'Avalanche', enigme: 'Enigme' },
  };
  let peakHunters: AdminPeakHuntersView = {
    enabled: true,
    spawnChannel: '#le-refuge',
    notificationChannel: '#commandes',
    raidChannel: null,
    mountainsCount: 289,
    dailyMountain: { date: '2026-12-20', mountainId: 'Mont_Blanc' },
    spawnsToday: 4,
    nextSpawns: [new Date('2026-12-20T18:00:00Z').toISOString()],
    activeSpawns: 1,
  };
  let party: AdminPartyView = {
    channelId: '444444444444444444',
    defaultRoleId: FAKE_ROLE,
    events: [
      {
        id: 'party-1',
        name: 'Soirée Rocket League',
        game: 'Rocket League',
        dateTime: new Date('2026-12-22T20:00:00Z').toISOString(),
        maxSlots: 8,
        status: 'pending',
        image: null,
        participants: [{ id: 'alice', name: 'Alice' }],
      },
    ],
  };
  let chatGaming: AdminChatGamingView = {
    enabled: true,
    channelId: '444444444444444444',
    games: [{ id: 'cg-1', name: 'Rocket League', description: 'Tournois', color: '#5865f2', image: null }],
  };
  let personalityTest: AdminPersonalityTestView = {
    channelId: CHANNEL_B,
    sessions: [{ testId: 'pt-1', subject: 'Quel sommet es-tu ?', createdAt: new Date('2026-12-19T14:00:00Z').toISOString() }],
  };
  let voice: AdminVoiceView = {
    enabled: true,
    notificationChannelId: CHANNEL_B,
    joinChannels: [{ id: FAKE_VOICE, name: 'Rejoindre', nameTemplate: 'Salon de {user}' }],
  };
  let featuresConfig: AdminFeaturesConfigView = {
    quiz: { enabled: true },
    general: { prefix: '!', primaryColor: '#dac1ff', welcomeChannelId: CHANNEL_A, commandesChannelId: CHANNEL_B, arcadeChannelId: null },
    'peak-hunters': {
      enabled: true,
      spawnChannelId: CHANNEL_A,
      notificationChannelId: CHANNEL_B,
      raidChannelId: null,
      activityPacksChannelId: CHANNEL_B,
    },
    'chat-gaming': { enabled: true, channelId: '444444444444444444' },
    party: { enabled: true, channelId: '444444444444444444', defaultRoleId: FAKE_ROLE },
    birthday: { enabled: true, channelId: CHANNEL_A },
    suggestion: { enabled: true, channelIds: [CHANNEL_B] },
    leveling: { enabled: true, taux: 1, notifLevelUp: true },
    'personality-test': { channelId: CHANNEL_B },
    'rocket-league': rlSettings,
  };

  const quizWorld = quizReportsWorld();
  quizWorld.sessions.push({
    sessionId: '2026-12-21-abc123',
    dateKey: '2026-12-21',
    questions: [{ id: 'bank:capitale-australie', question: 'Capitale de l’Australie ?', choices: ['Sydney', 'Canberra', 'Melbourne', 'Perth'], answer: 0, theme: '🌍 Géographie' }],
  });
  const quizReports = fakeQuizReportsService(quizWorld).service;

  return {
    guild: {
      meta: () => ({
        channels: [{ id: CHANNEL_A, name: 'le-refuge' }, { id: CHANNEL_B, name: 'commandes' }],
        forums: [{ id: '444444444444444444', name: 'jeux' }],
        voiceChannels: [{ id: FAKE_VOICE, name: 'Rejoindre' }],
        categories: [],
        roles: [{ id: FAKE_ROLE, name: 'Rocket' }],
      }),
      createChannel: async (body) => ({ ok: true, channel: { id: '999999999999999999', name: String(body.name ?? 'nouveau') } }),
    },
    refuge: {
      guildId: () => FAKE_GUILD_ID,
      config: refugeConfig,
      panels: refugePanels,
      channels: async () => [
        { id: CHANNEL_A, name: 'le-refuge', kind: 'text', parentName: null },
        { id: CHANNEL_B, name: 'commandes', kind: 'text', parentName: null },
        { id: CHANNEL_RL, name: 'rocket-league', kind: 'thread', parentName: 'jeux' },
      ],
    },
    christmasGift: {
      guildId: () => FAKE_GUILD_ID,
      claims: giftClaims,
      messages: giftMessages,
      channelName: channelId => (channelId === CHANNEL_A ? 'le-refuge' : null),
    },
    quizReports: { guildId: () => FAKE_GUILD_ID, service: () => quizReports },
    gamesHub: {
      guildId: () => FAKE_GUILD_ID,
      config: hubConfig,
      panels: hubPanels,
      channels: async () => [{ id: HUB_CHANNEL, name: 'jeux' }, { id: OTHER_CHANNEL, name: 'general' }],
      refugeChannelId: async () => CHANNEL_A,
    },
    challenges: () => challenges,
    rocketLeague: {
      channels: {
        listForumPosts: async () => [{ id: '555555555555555555', name: '🚀 Rocket League', archived: false }],
        createForumPost: async (_forumId, title) => ({ id: '666666666666666666', name: title, archived: false }),
      },
      overview: async () => fakeRocketLeagueOverview(tokenConfigured),
      settings: {
        load: async () => rlSettings,
        update: async (body) => {
          if (body.shopPostTime === 'pas-une-heure') return 'Heure invalide';
          rlSettings = { ...rlSettings, ...(body as Partial<RocketLeagueSettingsView>) };
          return null;
        },
      },
      tournaments: () => ({
        shop: { publishNow: async () => 'published' },
        tests: { announce: async () => ({ outcome: 'posted', title: '[TEST] 2v2 Soccar', basedOn: '2v2 Soccar', fictiveSecondChance: false }) },
      }),
      ranks: () => ({
        enabled: tokenConfigured(),
        podium: { postTest: async () => ({ outcome: 'posted', participants: 3 }) },
        ranks: { syncRoles: async () => ({ changed: 1, problem: null }) },
      }),
    },
    members: {
      users: async () => ({
        users: [
          { discordId: 'ada', name: 'Ada', lvl: 12, money: 520, activityPoints: 4200, totalMsg: 180, voiceTime: 7200, dailyStreak: 9 },
        ],
      }),
      economy: async (days): Promise<EconomyOverviewView> => ({
        days: Number(days) || 30,
        supply: 4500,
        distribution: { holders: 8, median: 420, p90: 950, max: 1200, min: 50, topDecileShare: 0.27 },
        byDay: [{ date: '2026-12-20', mint: 300, burn: -120, transfer: 80, count: 6 }],
        byReason: [{ reason: 'Paie hebdomadaire', flow: 'mint', total: 300, count: 3 }],
      }),
      payroll: async () => ({ ...payroll }),
      updatePayroll: async (body) => {
        if (typeof body.enabled === 'boolean') payroll.enabled = body.enabled;
        if (body.budgetPerActive !== undefined) payroll.budgetPerActive = Number(body.budgetPerActive) || payroll.budgetPerActive;
        if (body.smicPercent !== undefined) payroll.smicPercent = Number(body.smicPercent) || payroll.smicPercent;
        if (body.qualificationThreshold !== undefined) payroll.qualificationThreshold = Number(body.qualificationThreshold) || payroll.qualificationThreshold;
      },
      previewPayroll: async (query) => {
        const params = {
          budgetPerActive: Number(query.budgetPerActive) || payroll.budgetPerActive,
          smicPercent: Number(query.smicPercent) || payroll.smicPercent,
          qualificationThreshold: Number(query.qualificationThreshold) || payroll.qualificationThreshold,
        };
        return {
          params,
          scored: 4,
          qualified: 2,
          totalPaid: 300,
          median: 150,
          min: 110,
          max: 190,
          slips: [
            { userId: 'ada', name: 'Ada', points: 4200, share: 0.65, base: 45, variable: 145, total: 190 },
            { userId: 'bob', name: 'Bob', points: 2200, share: 0.35, base: 45, variable: 65, total: 110 },
          ],
        };
      },
      activityRoles: async () => structuredClone(roles),
      updateActivityRoles: async (body) => {
        if (typeof body.enabled === 'boolean') roles.enabled = body.enabled;
        if (body.activeThresholdPercent !== undefined) roles.activeThresholdPercent = Number(body.activeThresholdPercent) || roles.activeThresholdPercent;
        if (body.regularThresholdPercent !== undefined) roles.regularThresholdPercent = Number(body.regularThresholdPercent) || roles.regularThresholdPercent;
      },
      runWeeklyRotation: async () => {},
    },
    games: {
      quiz: async () => structuredClone(quiz),
      repostQuiz: async () => ({ ok: true, data: { ok: true } }),
      revealQuiz: async () => {
        quiz = { ...quiz, active: false, questions: [] };
      },
      arcade: async () => structuredClone(arcade),
      regenerateSchedule: async () => {},
      previewRecap: async () => {},
      spawnBingo: async () => {
        if (arcade.bingo.active) return { ok: false, status: 409, error: 'Un bingo est déjà en cours' };
        arcade.bingo.active = true;
        return { ok: true, data: { ok: true } };
      },
      setBingoCooldown: async (seconds) => {
        if (!Number.isInteger(seconds) || (seconds as number) < 0) return { ok: false, status: 400, error: 'Temps de recharge invalide' };
        arcade.bingo.cooldownSeconds = seconds as number;
        return { ok: true, data: { ok: true, cooldownSeconds: seconds as number } };
      },
      previewBingoAttemptsRepair: async () => ({ applied: false, history: BINGO_HISTORY, fixes: [] }),
      applyBingoAttemptsRepair: async (_confirmed) => ({ applied: true, history: BINGO_HISTORY, fixes: [] }),
      spawnJustePrix: async () => ({ ok: true, data: { ok: true } }),
      spawnAvalanche: async () => ({ ok: true, data: { ok: true } }),
      spawnEnigme: async () => {
        arcade.enigme.active = true;
        return { ok: true, data: { ok: true } };
      },
      resolveEnigme: async () => {
        if (!arcade.enigme.active) return { ok: false, status: 409, error: 'Aucune énigme en cours' };
        arcade.enigme.active = false;
        return { ok: true, data: { ok: true } };
      },
      toggleAllArcade: async (enabled) => {
        arcade.enabled = enabled;
        arcade.games = arcade.games.map((g) => ({ ...g, enabled }));
        return { ok: true, enabled };
      },
      toggleArcadeGame: async (game) => {
        if (!ARCADE_GAME_KEYS.includes(game as ArcadeGameKey)) return { ok: false, status: 400, error: 'Jeu inconnu' };
        const found = arcade.games.find((g) => g.key === game)!;
        found.enabled = !found.enabled;
        arcade.enabled = arcade.games.every((g) => g.enabled);
        return { ok: true, data: { ok: true, enabled: found.enabled } };
      },
      gameForum: async () => structuredClone(forum),
      setupGameForum: async (body) => {
        if (typeof body.forumChannelId === 'string' && body.forumChannelId) forum.forumChannelId = body.forumChannelId;
        return { ok: true, data: { ok: true } };
      },
    },
    peakHunters: {
      overview: async () => structuredClone(peakHunters),
      toggle: async () => {
        peakHunters.enabled = !peakHunters.enabled;
        featuresConfig['peak-hunters'].enabled = peakHunters.enabled;
        return { ok: true, enabled: peakHunters.enabled };
      },
      spawn: async () => ({ ok: true, data: { ok: true } }),
      giveExpeditions: async (tier, amount) => {
        if (!['sentier', 'falaise', 'sommet'].includes(String(tier ?? ''))) return { ok: false, status: 400, error: 'Palier inconnu' };
        const qty = parseInt(String(amount), 10);
        if (!Number.isFinite(qty) || qty < 1 || qty > 999) return { ok: false, status: 400, error: 'Quantité : entre 1 et 999' };
        return { ok: true, data: { ok: true, count: 8 } };
      },
    },
    community: {
      party: async () => structuredClone(party),
      createParty: async (body) => {
        const name = String(body.name ?? '').trim();
        const game = String(body.game ?? '').trim();
        if (!name || !game) return { ok: false, status: 400, error: 'Nom et jeu requis' };
        party.events.push({
          id: `party-${party.events.length + 1}`,
          name,
          game,
          dateTime: String(body.dateTime ?? new Date(Date.now() + 86_400_000).toISOString()),
          maxSlots: Number(body.maxSlots) || 10,
          status: 'pending',
          image: null,
          participants: [],
        });
        return { ok: true, data: { ok: true } };
      },
      startParty: async (id) => {
        const ev = party.events.find((e) => e.id === id);
        if (ev) ev.status = 'started';
        return { ok: true, data: { ok: true } };
      },
      endParty: async (id, body) => {
        const money = parseInt(String(body.money ?? '0'), 10) || 0;
        if (money < 0 || money > 100) return { ok: false, status: 400, error: 'Prime de soirée : entre 0 et 100 RC' };
        party.events = party.events.filter((e) => e.id !== id);
        return { ok: true, data: { ok: true } };
      },
      updatePartyImage: async (id, image) => {
        const url = String(image ?? '').trim();
        if (!url.startsWith('http')) return { ok: false, status: 400, error: "URL d'image invalide" };
        const ev = party.events.find((e) => e.id === id);
        if (ev) ev.image = url;
        return { ok: true, data: { ok: true } };
      },
      deleteParty: async (id) => {
        party.events = party.events.filter((e) => e.id !== id);
        return { ok: true, data: { ok: true } };
      },
      chatGaming: async () => structuredClone(chatGaming),
      createChatGamingGame: async (body) => {
        const name = String(body.name ?? '').trim();
        if (name.length < 2) return { ok: false, status: 400, error: 'Nom trop court' };
        chatGaming.games.push({ id: `cg-${chatGaming.games.length + 1}`, name, description: null, color: '#5865f2', image: null });
        return { ok: true, data: { ok: true } };
      },
      updateChatGamingGame: async () => ({ ok: true, data: { ok: true } }),
      deleteChatGamingGame: async (id) => {
        chatGaming.games = chatGaming.games.filter((g) => g.id !== id);
      },
      personalityTest: async () => structuredClone(personalityTest),
      launchPersonalityTest: async (subject) => {
        const text = String(subject ?? '').trim();
        if (!text) return { ok: false, status: 400, error: 'Sujet requis' };
        personalityTest.sessions.push({ testId: `pt-${personalityTest.sessions.length + 1}`, subject: text, createdAt: new Date().toISOString() });
        return { ok: true, data: { ok: true } };
      },
      closePersonalityTest: async (testId) => {
        const id = String(testId ?? '');
        if (!id) return { ok: false, status: 400, error: 'testId requis' };
        personalityTest.sessions = personalityTest.sessions.filter((s) => s.testId !== id);
        return { ok: true, data: { ok: true } };
      },
    },
    settings: {
      config: async () => structuredClone({ ...featuresConfig, 'rocket-league': rlSettings }),
      updateFeature: async (feature, body) => {
        if (!(feature in featuresConfig)) return { ok: false, status: 404, error: 'Feature inconnue' };
        if (feature === 'general' && typeof body.prefix === 'string' && body.prefix.trim()) {
          featuresConfig.general.prefix = body.prefix.trim();
        }
        if (feature === 'quiz' && typeof body.enabled === 'boolean') featuresConfig.quiz.enabled = body.enabled;
        if (feature === 'leveling' && typeof body.taux !== 'undefined') featuresConfig.leveling.taux = Number(body.taux) || 1;
        return { ok: true, data: { ok: true } };
      },
      voice: async () => structuredClone(voice),
      updateVoice: async (body) => {
        if (typeof body.enabled === 'boolean') voice.enabled = body.enabled;
        if ('notificationChannelId' in body) voice.notificationChannelId = String(body.notificationChannelId || '') || null;
      },
      addJoinChannel: async (channelId) => {
        const id = String(channelId ?? '');
        if (id !== FAKE_VOICE) return { ok: false, status: 400, error: 'Channel vocal invalide' };
        return { ok: true, data: { ok: true } };
      },
      removeJoinChannel: async (id) => {
        voice.joinChannels = voice.joinChannels.filter((j) => j.id !== id);
      },
    },
    tcg: fakeTcgAdminServices().deps,
  };
}
