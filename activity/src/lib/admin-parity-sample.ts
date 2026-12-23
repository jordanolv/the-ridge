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
  type AdminUserRow,
  type AdminVoiceView,
  type ArcadeGameKey,
  type EconomyOverviewView,
  type PayrollConfigView,
  type PayrollPreviewView,
} from '../../../src/web/admin/admin-parity.types';
import type { AdminMethod } from './admin-sections-api';
import { sampleAdminLogs } from './admin-sample';
import { previewQuizReportsCall } from './quiz-reports-sample';

const CH_REFUGE = '100000000000000001';
const CH_GENERAL = '100000000000000002';
const CH_GAMES = '100000000000000003';
const CH_COLLECTION = '100000000000000004';
const FORUM_RL = '200000000000000001';
const ROLE_RL = '300000000000000001';
const ROLE_MOD = '300000000000000002';
const VOICE_CAMP = '400000000000000001';

const usersSample: AdminUserRow[] = [
  { discordId: 'u-1', name: 'AlpineFox', lvl: 19, money: 1420, activityPoints: 6840, totalMsg: 1240, voiceTime: 54200, dailyStreak: 28 },
  { discordId: 'u-2', name: 'SummitK', lvl: 16, money: 980, activityPoints: 5310, totalMsg: 910, voiceTime: 41800, dailyStreak: 14 },
  { discordId: 'u-3', name: 'Glacier', lvl: 14, money: 740, activityPoints: 4120, totalMsg: 650, voiceTime: 29400, dailyStreak: 9 },
  { discordId: 'u-4', name: 'Sherpa', lvl: 12, money: 520, activityPoints: 2950, totalMsg: 480, voiceTime: 18600, dailyStreak: 5 },
  { discordId: 'u-5', name: 'Vercors', lvl: 9, money: 310, activityPoints: 1840, totalMsg: 290, voiceTime: 9300, dailyStreak: 2 },
];

let payrollState: PayrollConfigView = {
  enabled: true,
  budgetPerActive: 150,
  smicPercent: 30,
  qualificationThreshold: 1800,
};

let rolesState: ActivityRolesView = {
  enabled: true,
  activeThresholdPercent: 10,
  regularThresholdPercent: 60,
  roleIds: { podium: ROLE_RL, active: ROLE_MOD, regular: null, inactive: null },
  roles: { podium: 'Rocket League', active: 'Validateur', regular: null, inactive: null },
};

let quizState: AdminQuizView = {
  active: true,
  activeUntil: new Date(Date.now() + 4 * 3600_000).toISOString(),
  participants: 9,
  answered: 7,
  questions: [
    {
      id: 'q-1',
      theme: 'Montagnes du monde',
      subtheme: 'Himalaya',
      question: 'Quel est le deuxième plus haut sommet de la Terre ?',
      choices: ['K2', 'Kangchenjunga', 'Lhotse', 'Makalu'],
      answer: 0,
      image: null,
      picks: 5,
      answered: 4,
      correct: 3,
    },
    {
      id: 'q-2',
      theme: 'Culture jeu vidéo',
      subtheme: 'Rocket League',
      question: 'Quelle arène est associée au mode Hoops ?',
      choices: ['Dunk House', 'DFH Stadium', 'Mannfield', 'Neo Tokyo'],
      answer: 0,
      image: null,
      picks: 4,
      answered: 3,
      correct: 3,
    },
  ],
};

let arcadeState: AdminArcadeView = {
  enabled: true,
  games: ARCADE_GAME_KEYS.map((key, index) => ({ key, enabled: true, totalGames: 14 + index * 7 })),
  schedule: {
    days: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'],
    games: {
      '2026-12-14': 'bingo',
      '2026-12-15': 'justePrix',
      '2026-12-16': 'avalanche',
      '2026-12-17': 'enigme',
      '2026-12-18': 'bingo',
      '2026-12-19': 'enigme',
      '2026-12-20': 'justePrix',
    },
  },
  bingo: { active: false, nextSpawnAt: new Date(Date.now() + 3 * 3600_000).toISOString(), guessCount: 0, cooldownSeconds: 300, maxCooldownSeconds: 3600 },
  justePrix: { active: true, endsAt: new Date(Date.now() + 5 * 3600_000).toISOString(), nextSpawnAt: null, guessCount: 11 },
  avalanche: { active: false, registrationEndsAt: null, playerCount: 0, eliminatedCount: 0 },
  enigme: { active: false, type: null, endsAt: null, nextSpawnAt: null, solverCount: 0, attemptCount: 0 },
};

let gameForumState: AdminGameForumView = {
  hubChannelId: CH_GAMES,
  hubChannelName: '🕹️・jeux',
  forumChannelId: FORUM_RL,
  forumName: '🚗・rocket-league',
  quizThreadName: '❓ Quiz',
  bingoThreadName: '🎯 Bingo',
  arcadeThreadName: '🕹️ Arcade',
  justePrixThreadName: '💰 Juste Prix',
  avalancheThreadName: '🏔️ Avalanche',
  enigmeThreadName: '🧩 Énigme',
  announceChannelId: CH_GENERAL,
  announceChannelName: '💬・général',
  scheduleChannelId: CH_GAMES,
  scheduleChannelName: '🕹️・jeux',
  pingRoleNames: { quiz: 'Quiz', bingo: 'Bingo', justePrix: 'Juste Prix', avalanche: 'Avalanche', enigme: 'Énigme' },
};

let peakHuntersState: AdminPeakHuntersView = {
  enabled: true,
  spawnChannel: '#🏔️・sommets',
  notificationChannel: '#💬・général',
  raidChannel: '#💬・général',
  mountainsCount: 289,
  dailyMountain: { date: '2026-12-20', mountainId: 'Mont_Blanc' },
  spawnsToday: 4,
  nextSpawns: [new Date(Date.now() + 90 * 60_000).toISOString()],
  activeSpawns: 1,
};

let partyState: AdminPartyView = {
  channelId: FORUM_RL,
  defaultRoleId: ROLE_RL,
  events: [
    {
      id: 'party-1',
      name: 'Soirée Tournoi 2v2',
      game: 'Rocket League',
      dateTime: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      maxSlots: 8,
      status: 'pending',
      image: null,
      participants: [
        { id: 'u-1', name: 'AlpineFox' },
        { id: 'u-2', name: 'SummitK' },
      ],
    },
    {
      id: 'party-2',
      name: 'Session Détente',
      game: 'Among Us',
      dateTime: new Date(Date.now() - 3600_000).toISOString(),
      maxSlots: 10,
      status: 'started',
      image: null,
      participants: [
        { id: 'u-1', name: 'AlpineFox' },
        { id: 'u-3', name: 'Glacier' },
      ],
    },
  ],
};

let chatGamingState: AdminChatGamingView = {
  enabled: true,
  channelId: FORUM_RL,
  games: [
    { id: 'cg-1', name: 'Rocket League', description: 'Tournois et sessions ranked', color: '#5865f2', image: null },
    { id: 'cg-2', name: 'Valorant', description: 'Escouades du soir', color: '#ff4655', image: null },
  ],
};

let personalityTestState: AdminPersonalityTestView = {
  channelId: CH_GENERAL,
  sessions: [{ testId: 'pt-1', subject: 'Quel type de montagnard es-tu ?', createdAt: new Date(Date.now() - 5 * 3600_000).toISOString() }],
};

let voiceState: AdminVoiceView = {
  enabled: true,
  notificationChannelId: CH_GENERAL,
  joinChannels: [{ id: VOICE_CAMP, name: 'Camp de base', nameTemplate: 'Salon de {user}' }],
};

let featuresConfigState: AdminFeaturesConfigView = {
  quiz: { enabled: true },
  general: {
    prefix: '!',
    primaryColor: '#dac1ff',
    welcomeChannelId: CH_REFUGE,
    commandesChannelId: CH_GENERAL,
    arcadeChannelId: CH_GAMES,
  },
  'peak-hunters': {
    enabled: true,
    spawnChannelId: CH_COLLECTION,
    notificationChannelId: CH_GENERAL,
    raidChannelId: CH_GENERAL,
    activityPacksChannelId: CH_COLLECTION,
  },
  'chat-gaming': { enabled: true, channelId: FORUM_RL },
  party: { enabled: true, channelId: FORUM_RL, defaultRoleId: ROLE_RL },
  birthday: { enabled: true, channelId: CH_GENERAL },
  suggestion: { enabled: true, channelIds: [CH_GENERAL, CH_GAMES] },
  leveling: { enabled: true, taux: 1, notifLevelUp: true },
  'personality-test': { channelId: CH_GENERAL },
  'rocket-league': {
    enabled: true,
    channelId: CH_GENERAL,
    roleId: ROLE_RL,
    modes: ['Soccar'],
    teamSizes: [2, 3],
    shopEnabled: true,
    shopChannelId: CH_GENERAL,
    shopPostTime: '21:05',
    podiumEnabled: true,
    podiumChannelId: CH_GENERAL,
    podiumMinWins: 5,
    podiumRewards: { wins: [30, 20, 10], mmr: [30, 20, 10], mvp: [30, 20, 10] },
    rankRolesEnabled: false,
    rankRoles: [],
  },
};

function economySnapshot(days: number): EconomyOverviewView {
  return {
    days,
    supply: 18_420,
    distribution: { holders: 19, median: 620, p90: 1420, max: 2180, min: 45, topDecileShare: 0.24 },
    byDay: [
      { date: '2026-12-20', mint: 480, burn: -210, transfer: 120, count: 14 },
      { date: '2026-12-19', mint: 620, burn: -340, transfer: 90, count: 18 },
      { date: '2026-12-18', mint: 390, burn: -180, transfer: 60, count: 11 },
    ],
    byReason: [
      { reason: 'Paie hebdomadaire', flow: 'mint', total: 1450, count: 11 },
      { reason: 'Boutique — pack Peak Hunters', flow: 'burn', total: -920, count: 9 },
      { reason: 'Daily', flow: 'mint', total: 340, count: 42 },
      { reason: 'Pari entre membres', flow: 'transfer', total: 270, count: 6 },
    ],
  };
}

function payrollPreview(params: URLSearchParams): PayrollPreviewView {
  const budgetPerActive = Number(params.get('budgetPerActive')) || payrollState.budgetPerActive;
  const smicPercent = Number(params.get('smicPercent')) || payrollState.smicPercent;
  const qualificationThreshold = Number(params.get('qualificationThreshold')) || payrollState.qualificationThreshold;
  const qualified = usersSample.filter((u) => u.activityPoints >= qualificationThreshold);
  const totalPoints = qualified.reduce((sum, u) => sum + u.activityPoints, 0) || 1;
  const pool = qualified.length * budgetPerActive;
  const base = qualified.length ? Math.round((pool * (smicPercent / 100)) / qualified.length) : 0;
  const variablePool = Math.max(0, pool - base * qualified.length);
  const slips = qualified.map((u) => {
    const share = u.activityPoints / totalPoints;
    const variable = Math.round(variablePool * share);
    return { userId: u.discordId, name: u.name, points: u.activityPoints, share, base, variable, total: base + variable };
  });
  const totals = slips.map((s) => s.total).sort((a, b) => a - b);
  return {
    params: { budgetPerActive, smicPercent, qualificationThreshold },
    scored: usersSample.length,
    qualified: slips.length,
    totalPaid: slips.reduce((sum, s) => sum + s.total, 0),
    median: totals.length ? totals[Math.floor(totals.length / 2)] : 0,
    min: totals[0] ?? 0,
    max: totals[totals.length - 1] ?? 0,
    slips,
  };
}

export function previewParityCall(method: AdminMethod, rawPath: string, body?: unknown): unknown | undefined {
  const [path, queryString = ''] = rawPath.split('?');
  const params = new URLSearchParams(queryString);
  const payload = (body ?? {}) as Record<string, unknown>;

  if (method === 'GET' && path === '/logs') {
    const level = params.get('level') as 'info' | 'success' | 'warning' | 'error' | null;
    const feature = params.get('feature');
    const kind = params.get('kind');
    const q = params.get('q')?.trim().toLowerCase();
    const page = sampleAdminLogs({ level: level || undefined, before: params.get('before') || undefined, limit: 50 });
    return {
      ...page,
      logs: page.logs.filter((log) => {
        if (feature && log.feature !== feature) return false;
        if (kind && log.kind !== kind) return false;
        if (q && !`${log.title ?? ''} ${log.message}`.toLowerCase().includes(q)) return false;
        return true;
      }),
    };
  }

  if (method === 'GET' && path === '/users') {
    const sort = params.get('sort') ?? 'activity';
    const keyMap: Record<string, keyof AdminUserRow> = {
      activity: 'activityPoints',
      messages: 'totalMsg',
      voice: 'voiceTime',
      level: 'lvl',
      money: 'money',
    };
    const field = keyMap[sort] ?? 'activityPoints';
    return { users: [...usersSample].sort((a, b) => Number(b[field]) - Number(a[field])) };
  }

  if (method === 'GET' && path === '/economy') {
    return economySnapshot(Number(params.get('days')) || 30);
  }

  if (method === 'GET' && path === '/payroll') return { ...payrollState };
  if (method === 'POST' && path === '/payroll') {
    if (typeof payload.enabled === 'boolean') payrollState.enabled = payload.enabled;
    if (payload.budgetPerActive !== undefined) payrollState.budgetPerActive = Number(payload.budgetPerActive) || payrollState.budgetPerActive;
    if (payload.smicPercent !== undefined) payrollState.smicPercent = Number(payload.smicPercent) || payrollState.smicPercent;
    if (payload.qualificationThreshold !== undefined) {
      payrollState.qualificationThreshold = Number(payload.qualificationThreshold) || payrollState.qualificationThreshold;
    }
    return { ok: true };
  }
  if (method === 'GET' && path === '/payroll/preview') return payrollPreview(params);

  if (method === 'GET' && path === '/activity-roles') return structuredClone(rolesState);
  if (method === 'POST' && path === '/activity-roles') {
    if (typeof payload.enabled === 'boolean') rolesState.enabled = payload.enabled;
    if (payload.activeThresholdPercent !== undefined) rolesState.activeThresholdPercent = Number(payload.activeThresholdPercent) || rolesState.activeThresholdPercent;
    if (payload.regularThresholdPercent !== undefined) rolesState.regularThresholdPercent = Number(payload.regularThresholdPercent) || rolesState.regularThresholdPercent;
    for (const [bodyKey, key] of [
      ['podiumRoleId', 'podium'],
      ['activeRoleId', 'active'],
      ['regularRoleId', 'regular'],
      ['inactiveRoleId', 'inactive'],
    ] as const) {
      if (bodyKey in payload) rolesState.roleIds[key] = typeof payload[bodyKey] === 'string' && payload[bodyKey] ? String(payload[bodyKey]) : null;
    }
    return { ok: true };
  }
  if (method === 'POST' && path === '/activity-roles/run') return { ok: true };

  const quizReports = previewQuizReportsCall(method, path, payload);
  if (quizReports !== undefined) return quizReports;

  if (method === 'GET' && path === '/quiz') return structuredClone(quizState);
  if (method === 'POST' && path === '/quiz/repost') {
    quizState = { ...quizState, active: true };
    return { ok: true };
  }
  if (method === 'POST' && path === '/quiz/reveal') {
    quizState = { ...quizState, active: false, participants: 0, answered: 0, questions: [] };
    return { ok: true };
  }

  if (method === 'GET' && path === '/arcade') return structuredClone(arcadeState);
  if (method === 'POST' && path === '/arcade/schedule/generate') return { ok: true };
  if (method === 'POST' && path === '/arcade/recap/preview') return { ok: true };
  if (method === 'POST' && path === '/arcade/bingo/spawn') {
    arcadeState.bingo.active = true;
    return { ok: true };
  }
  if (method === 'POST' && path === '/arcade/bingo/cooldown') {
    arcadeState.bingo.cooldownSeconds = Number(payload.seconds);
    return { ok: true, cooldownSeconds: arcadeState.bingo.cooldownSeconds };
  }
  if (path === '/arcade/bingo/attempts-repair') {
    const applied = method === 'POST' && payload.apply === true;
    return { applied, fixes: [{ userId: '1', name: 'Ada', wins: 4, before: 461, after: 30 }] };
  }
  if (method === 'POST' && path === '/arcade/juste-prix/spawn') {
    arcadeState.justePrix.active = true;
    return { ok: true };
  }
  if (method === 'POST' && path === '/arcade/avalanche/spawn') {
    arcadeState.avalanche.active = true;
    return { ok: true };
  }
  if (method === 'POST' && path === '/arcade/enigme/spawn') {
    arcadeState.enigme = { ...arcadeState.enigme, active: true, type: 'Classique' };
    return { ok: true };
  }
  if (method === 'POST' && path === '/arcade/enigme/resolve') {
    arcadeState.enigme = { ...arcadeState.enigme, active: false, type: null };
    return { ok: true };
  }
  if (method === 'POST' && path === '/arcade/toggle-all') {
    const enabled = Boolean(payload.enabled);
    arcadeState.enabled = enabled;
    arcadeState.games = arcadeState.games.map((g) => ({ ...g, enabled }));
    return { ok: true, enabled };
  }
  if (method === 'POST' && path === '/arcade/toggle') {
    const game = String(payload.game ?? '') as ArcadeGameKey;
    const found = arcadeState.games.find((g) => g.key === game);
    if (!found) throw new Error('Jeu inconnu');
    found.enabled = !found.enabled;
    arcadeState.enabled = arcadeState.games.every((g) => g.enabled);
    return { ok: true, enabled: found.enabled };
  }

  if (method === 'GET' && path === '/game-forum') return structuredClone(gameForumState);
  if (method === 'POST' && path === '/game-forum/setup') {
    if (!gameForumState.hubChannelId && typeof payload.forumChannelId === 'string' && payload.forumChannelId) gameForumState.forumChannelId = payload.forumChannelId;
    if ('announceChannelId' in payload) gameForumState.announceChannelId = typeof payload.announceChannelId === 'string' && payload.announceChannelId ? payload.announceChannelId : null;
    if ('scheduleChannelId' in payload) gameForumState.scheduleChannelId = typeof payload.scheduleChannelId === 'string' && payload.scheduleChannelId ? payload.scheduleChannelId : null;
    return { ok: true };
  }

  if (method === 'GET' && path === '/peak-hunters') return structuredClone(peakHuntersState);
  if (method === 'POST' && path === '/peak-hunters/toggle') {
    peakHuntersState.enabled = !peakHuntersState.enabled;
    featuresConfigState['peak-hunters'].enabled = peakHuntersState.enabled;
    return { ok: true, enabled: peakHuntersState.enabled };
  }
  if (method === 'POST' && path === '/peak-hunters/spawn') {
    peakHuntersState.activeSpawns += 1;
    return { ok: true };
  }
  if (method === 'POST' && path === '/peak-hunters/give-expeditions') return { ok: true, count: usersSample.length };

  if (method === 'GET' && path === '/party') return structuredClone(partyState);
  if (method === 'POST' && path === '/party/events') {
    partyState.events.unshift({
      id: `party-${Date.now()}`,
      name: String(payload.name ?? 'Nouvelle soirée'),
      game: String(payload.game ?? 'Libre'),
      dateTime: String(payload.dateTime ?? new Date(Date.now() + 86_400_000).toISOString()),
      maxSlots: Number(payload.maxSlots) || 10,
      status: 'pending',
      image: typeof payload.image === 'string' && payload.image.startsWith('http') ? payload.image : null,
      participants: [],
    });
    return { ok: true };
  }
  const partyAction = path.match(/^\/party\/events\/([^/]+)(?:\/(start|end|image))?$/);
  if (partyAction) {
    const id = decodeURIComponent(partyAction[1]);
    const action = partyAction[2];
    if (method === 'POST' && action === 'start') {
      const ev = partyState.events.find((e) => e.id === id);
      if (ev) ev.status = 'started';
      return { ok: true };
    }
    if (method === 'POST' && action === 'end') {
      partyState.events = partyState.events.filter((e) => e.id !== id);
      return { ok: true };
    }
    if (method === 'POST' && action === 'image') {
      const ev = partyState.events.find((e) => e.id === id);
      if (ev) ev.image = String(payload.image ?? '');
      return { ok: true };
    }
    if (method === 'DELETE' && !action) {
      partyState.events = partyState.events.filter((e) => e.id !== id);
      return { ok: true };
    }
  }

  if (method === 'GET' && path === '/chat-gaming') return structuredClone(chatGamingState);
  if (method === 'POST' && path === '/chat-gaming/games') {
    chatGamingState.games.push({
      id: `cg-${Date.now()}`,
      name: String(payload.name ?? 'Nouveau jeu'),
      description: String(payload.description ?? '') || null,
      color: typeof payload.color === 'string' ? payload.color : '#5865f2',
      image: typeof payload.image === 'string' && payload.image.startsWith('http') ? payload.image : null,
    });
    return { ok: true };
  }
  const cgMatch = path.match(/^\/chat-gaming\/games\/([^/]+)$/);
  if (cgMatch) {
    const id = decodeURIComponent(cgMatch[1]);
    if (method === 'PUT') {
      const game = chatGamingState.games.find((g) => g.id === id);
      if (game) {
        if (payload.name) game.name = String(payload.name);
        if ('description' in payload) game.description = String(payload.description ?? '') || null;
        if (typeof payload.color === 'string') game.color = payload.color;
        if ('image' in payload) game.image = typeof payload.image === 'string' && payload.image ? payload.image : null;
      }
      return { ok: true };
    }
    if (method === 'DELETE') {
      chatGamingState.games = chatGamingState.games.filter((g) => g.id !== id);
      return { ok: true };
    }
  }

  if (method === 'GET' && path === '/personality-test') return structuredClone(personalityTestState);
  if (method === 'POST' && path === '/personality-test/launch') {
    personalityTestState.sessions.unshift({
      testId: `pt-${Date.now()}`,
      subject: String(payload.subject ?? ''),
      createdAt: new Date().toISOString(),
    });
    return { ok: true };
  }
  if (method === 'POST' && path === '/personality-test/close') {
    const id = String(payload.testId ?? '');
    personalityTestState.sessions = personalityTestState.sessions.filter((s) => s.testId !== id);
    return { ok: true };
  }

  if (method === 'GET' && path === '/voice') return structuredClone(voiceState);
  if (method === 'POST' && path === '/voice') {
    if (typeof payload.enabled === 'boolean') voiceState.enabled = payload.enabled;
    if ('notificationChannelId' in payload) {
      voiceState.notificationChannelId = typeof payload.notificationChannelId === 'string' && payload.notificationChannelId ? payload.notificationChannelId : null;
    }
    return { ok: true };
  }
  if (method === 'POST' && path === '/voice/join-channels') {
    const channelId = String(payload.channelId ?? '');
    if (channelId && !voiceState.joinChannels.some((j) => j.id === channelId)) {
      voiceState.joinChannels.push({ id: channelId, name: 'Salon vocal', nameTemplate: 'Salon de {user}' });
    }
    return { ok: true };
  }
  const voiceJoinMatch = path.match(/^\/voice\/join-channels\/([^/]+)$/);
  if (method === 'DELETE' && voiceJoinMatch) {
    const id = decodeURIComponent(voiceJoinMatch[1]);
    voiceState.joinChannels = voiceState.joinChannels.filter((j) => j.id !== id);
    return { ok: true };
  }

  if (method === 'GET' && path === '/config') return structuredClone(featuresConfigState);
  const configMatch = path.match(/^\/config\/([^/]+)$/);
  if (method === 'POST' && configMatch) {
    const feature = decodeURIComponent(configMatch[1]) as keyof AdminFeaturesConfigView;
    if (feature in featuresConfigState) {
      Object.assign(featuresConfigState[feature] as Record<string, unknown>, payload);
      if (feature === 'peak-hunters' && typeof payload.enabled === 'boolean') peakHuntersState.enabled = payload.enabled;
      if (feature === 'chat-gaming' && typeof payload.enabled === 'boolean') chatGamingState.enabled = payload.enabled;
      if (feature === 'chat-gaming' && 'channelId' in payload) chatGamingState.channelId = (payload.channelId as string | null) ?? null;
      if (feature === 'party' && 'channelId' in payload) partyState.channelId = (payload.channelId as string | null) ?? null;
      if (feature === 'party' && 'defaultRoleId' in payload) partyState.defaultRoleId = (payload.defaultRoleId as string | null) ?? null;
      if (feature === 'personality-test' && 'channelId' in payload) personalityTestState.channelId = (payload.channelId as string | null) ?? null;
    }
    return { ok: true };
  }

  return undefined;
}
