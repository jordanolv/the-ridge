import type { ChallengeConfig, ChallengeRecord, ProofRecord } from '../../../src/features/challenges/challenge.types';
import { REFUGE_SECTIONS } from '../../../src/features/refuge/refuge-panel.catalog';
import { REFUGE_ACTION_KEYS, type RefugeActionKey, type RefugeSettings } from '../../../src/features/refuge/refuge.types';
import { DEFAULT_GAMES_HUB_SETTINGS, type GamesHubSettings } from '../../../src/features/games-hub/games-hub.types';
import type {
  ChallengeDetailsView,
  ChallengeListView,
  ChallengePreviewView,
  ChristmasGiftAdminView,
  GamesHubAdminSnapshot,
  GuildMeta,
  RefugeAdminSnapshot,
  RefugeChannelOption,
  RlForumPostView,
  RocketLeagueOverview,
  RocketLeagueSettingsView,
} from '../../../src/web/admin/admin-sections.types';
import type { AdminMethod } from './admin-sections-api';
import { previewParityCall } from './admin-parity-sample';
import { previewTcgCall } from './tcg-admin-preview';

const CH_REFUGE = '100000000000000001';
const CH_GENERAL = '100000000000000002';
const CH_GAMES = '100000000000000003';
const CH_COLLECTION = '100000000000000004';
const CH_CHALLENGES = '100000000000000005';
const CH_RL_THREAD = '100000000000000006';
const FORUM_RL = '200000000000000001';
const POST_RL_TOURN = '200000000000000011';
const POST_RL_SHOP = '200000000000000012';
const ROLE_RL = '300000000000000001';
const ROLE_MOD = '300000000000000002';
const ROLE_CHAMP = '300000000000000003';
const ROLE_GC = '300000000000000004';

const guildMeta: GuildMeta = {
  channels: [
    { id: CH_REFUGE, name: '🧭・le-refuge' },
    { id: CH_GENERAL, name: '💬・général' },
    { id: CH_GAMES, name: '🕹️・jeux' },
    { id: CH_COLLECTION, name: '🏔️・sommets' },
    { id: CH_CHALLENGES, name: '🏁・challenges' },
  ],
  forums: [{ id: FORUM_RL, name: '🚗・rocket-league' }],
  voiceChannels: [{ id: '400000000000000001', name: 'Camp de base' }],
  categories: [
    { id: '500000000000000001', name: 'Jeux' },
    { id: '500000000000000002', name: 'Archives' },
  ],
  roles: [
    { id: ROLE_RL, name: 'Rocket League' },
    { id: ROLE_MOD, name: 'Validateur' },
    { id: ROLE_CHAMP, name: 'Champion' },
    { id: ROLE_GC, name: 'Grand Champion' },
  ],
};

const refugeChannels: RefugeChannelOption[] = [
  { id: CH_REFUGE, name: '🧭・le-refuge', kind: 'text', parentName: null },
  { id: CH_GENERAL, name: '💬・général', kind: 'text', parentName: null },
  { id: CH_GAMES, name: '🕹️・jeux', kind: 'text', parentName: null },
  { id: CH_COLLECTION, name: '🏔️・sommets', kind: 'text', parentName: null },
  { id: CH_CHALLENGES, name: '🏁・challenges', kind: 'text', parentName: null },
  { id: CH_RL_THREAD, name: 'Tournois & ranks', kind: 'thread', parentName: '🚗・rocket-league' },
];

let refugeConfig: RefugeSettings = {
  panelChannelId: CH_REFUGE,
  activityChannelId: CH_GENERAL,
  rocketLeagueChannelId: CH_RL_THREAD,
  collectionChannelId: null,
  challengesChannelId: null,
  title: '🧭 Le Refuge — Camp de base',
  description: 'Accède à ton profil, ton daily, tes stats Rocket League et au camp de base en un clic.',
  sections: REFUGE_SECTIONS.map(section => ({ id: section.id, enabled: true })),
  activityButtons: { inventory: true, shop: true, cards: true, boosters: true, home: true },
  actions: Object.fromEntries(
    REFUGE_ACTION_KEYS.map(key => [
      key,
      { enabled: true, publicEcho: key === 'daily' ? 'milestone_only' : key === 'balance' ? 'off' : 'always', cooldownSeconds: 600 },
    ]),
  ) as Record<RefugeActionKey, { enabled: boolean; publicEcho: 'off' | 'always' | 'milestone_only'; cooldownSeconds: number }>,
  contextualButtonsEnabled: true,
  ascensionRecordsEnabled: true,
  highlights: {
    enabled: true,
    rlRankUpEnabled: true,
    leaderboardLeaderEnabled: true,
    dailyStreakEnabled: true,
    dailyStreakMilestones: [7, 14, 30, 60, 100],
    highlightCooldownSeconds: 300,
  },
};

let refugePanel = { published: true, channelId: CH_REFUGE as string | null, messageId: '910000000000000001' as string | null, upToDate: true };

let christmasGiftMessageId: string | null = null;

function christmasGiftView(): ChristmasGiftAdminView {
  const refugeChannel = refugeConfig.panelChannelId ? { id: refugeConfig.panelChannelId, name: 'le-refuge' } : null;
  return {
    year: 2026,
    phase: 'before',
    opensAt: '2026-12-24T23:00:00.000Z',
    closesAt: '2026-12-25T23:00:00.000Z',
    openings: 0,
    refugeChannel,
    message: { published: christmasGiftMessageId !== null, upToDate: true, channel: christmasGiftMessageId ? refugeChannel : null, messageId: christmasGiftMessageId },
  };
}

function refugeSnapshot(): RefugeAdminSnapshot {
  return {
    config: structuredClone(refugeConfig),
    panel: { configuredChannelId: refugeConfig.panelChannelId, ...refugePanel },
    targets: {
      activityChannelId: { channelId: refugeConfig.activityChannelId ?? CH_GENERAL, source: refugeConfig.activityChannelId ? 'refuge' : 'fallback' },
      rocketLeagueChannelId: { channelId: refugeConfig.rocketLeagueChannelId ?? CH_RL_THREAD, source: refugeConfig.rocketLeagueChannelId ? 'refuge' : 'fallback' },
      collectionChannelId: { channelId: refugeConfig.collectionChannelId ?? CH_COLLECTION, source: refugeConfig.collectionChannelId ? 'refuge' : 'fallback' },
      challengesChannelId: { channelId: refugeConfig.challengesChannelId ?? CH_CHALLENGES, source: refugeConfig.challengesChannelId ? 'refuge' : 'fallback' },
    },
    channels: refugeChannels,
    catalog: {
      sections: REFUGE_SECTIONS,
      actions: REFUGE_ACTION_KEYS,
      limits: { maxRows: 5, maxButtonsPerRow: 5, titleMaxLength: 80, descriptionMaxLength: 1000, maxCooldownSeconds: 86400, maxMilestones: 20 },
    },
  };
}

let hubConfig: GamesHubSettings = { ...DEFAULT_GAMES_HUB_SETTINGS, channelId: CH_GAMES };
let hubPanel = { published: true, channelId: CH_GAMES as string | null, messageId: '920000000000000001' as string | null };

function gamesHubSnapshot(): GamesHubAdminSnapshot {
  return {
    config: { ...hubConfig },
    panel: { configuredChannelId: hubConfig.channelId, ...hubPanel },
    channels: guildMeta.channels,
    channelWarning: null,
  };
}

const CHALLENGE_DEFAULTS: ChallengeConfig = {
  title: '',
  rules: '',
  unit: 'km/h',
  firstTarget: 50,
  finalTarget: 150,
  increment: 10,
  resetAfterMissedDays: 2,
  playerCooldownDays: 2,
  recapTime: '21:00',
  rewardAmount: 25,
  allowSelfValidation: false,
  validatorRoleId: null,
  milestones: [],
  proofKinds: ['video', 'image'],
  proofOnlyThread: true,
};

let challengesStore: ChallengeRecord[] = [
  {
    id: 'ch-vitesse',
    kind: 'daily-relay',
    revision: 4,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    title: 'Relais vitesse Rocket League',
    rules: 'Poste un clip ou une capture montrant la vitesse du tir sur le ralenti.',
    unit: 'km/h',
    firstTarget: 80,
    finalTarget: 140,
    increment: 10,
    resetAfterMissedDays: 2,
    playerCooldownDays: 2,
    recapTime: '21:00',
    rewardAmount: 25,
    allowSelfValidation: false,
    validatorRoleId: ROLE_MOD,
    milestones: [
      { target: 100, reward: { money: 40 } },
      { target: 140, reward: { money: 80 } },
    ],
    proofKinds: ['video', 'image'],
    proofOnlyThread: true,
    status: 'published',
    state: {
      currentTarget: 110,
      streak: 3,
      recordTarget: 100,
      recordStreak: 3,
      recordDay: '2026-12-19',
      lastValidatedDay: '2026-12-19',
      lastResetDay: null,
      completedDay: null,
      resetUndo: null,
      missedDaysFrom: null,
    },
    contributions: [
      {
        proofId: 'proof-1',
        userId: 'u-emma',
        day: '2026-12-17',
        target: 80,
        reviewerId: 'u-admin',
        validatedAt: new Date('2026-12-17T18:10:00Z'),
        reward: { amount: 25, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-17T20:00:00Z'), error: null },
      },
      {
        proofId: 'proof-2',
        userId: 'u-hugo',
        day: '2026-12-18',
        target: 90,
        reviewerId: 'u-admin',
        validatedAt: new Date('2026-12-18T19:05:00Z'),
        reward: { amount: 25, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-18T20:00:00Z'), error: null },
      },
      {
        proofId: 'proof-3',
        userId: 'u-lina',
        day: '2026-12-19',
        target: 100,
        reviewerId: 'u-admin',
        validatedAt: new Date('2026-12-19T17:42:00Z'),
        reward: { amount: 25, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-19T20:00:00Z'), error: null },
      },
    ],
    milestoneAwards: [
      {
        target: 100,
        day: '2026-12-19',
        proofId: 'proof-3',
        reachedAt: new Date('2026-12-19T17:42:00Z'),
        recapDay: '2026-12-19',
        payouts: [
          { userId: 'u-emma', reward: { amount: 40, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-19T20:00:00Z'), error: null } },
          { userId: 'u-hugo', reward: { amount: 40, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-19T20:00:00Z'), error: null } },
          { userId: 'u-lina', reward: { amount: 40, status: 'paid', claimedAt: null, paidAt: new Date('2026-12-19T20:00:00Z'), error: null } },
        ],
      },
    ],
    recap: { day: '2026-12-19', status: 'posted', claimedAt: null, messageId: '930000000000000005', final: false },
    voidedLocks: [],
    publishLeaseUntil: null,
    publishedAt: new Date('2026-12-16T12:00:00Z'),
    closedAt: null,
    discord: {
      channelId: CH_CHALLENGES,
      headerMessageId: '930000000000000001',
      threadId: '930000000000000002',
      headerSyncedRevision: 4,
      headerInvalidations: 0,
      lastError: null,
    },
  },
  {
    id: 'ch-draft',
    kind: 'daily-relay',
    revision: 1,
    createdAt: new Date('2026-12-19T14:00:00Z'),
    title: 'Relais pompes hivernal',
    rules: 'Une courte vidéo de la série complète, sans coupure.',
    unit: 'pompes',
    firstTarget: 15,
    finalTarget: null,
    increment: 5,
    resetAfterMissedDays: 2,
    playerCooldownDays: 2,
    recapTime: '20:30',
    rewardAmount: 20,
    allowSelfValidation: true,
    validatorRoleId: null,
    milestones: [{ target: 50, reward: { money: 50 } }],
    proofKinds: ['video'],
    proofOnlyThread: true,
    status: 'draft',
    state: {
      currentTarget: 15,
      streak: 0,
      recordTarget: null,
      recordStreak: 0,
      recordDay: null,
      lastValidatedDay: null,
      lastResetDay: null,
      completedDay: null,
      resetUndo: null,
      missedDaysFrom: null,
    },
    contributions: [],
    milestoneAwards: [],
    recap: { day: null, status: null, claimedAt: null, messageId: null, final: false },
    voidedLocks: [],
    publishLeaseUntil: null,
    publishedAt: null,
    closedAt: null,
    discord: { channelId: null, headerMessageId: null, threadId: null, headerSyncedRevision: 0, headerInvalidations: 0, lastError: null },
  },
];

let proofsStore: (ProofRecord & { userName: string; reviewerName: string | null })[] = [
  {
    id: 'proof-pending-1',
    challengeId: 'ch-vitesse',
    threadId: '930000000000000002',
    messageId: '930000000000000099',
    userId: 'u-malo',
    userName: 'Malo',
    postedAt: new Date('2026-12-20T00:45:00Z'),
    day: '2026-12-20',
    attachments: [{ url: 'https://discord.com', name: 'tir-114kmh.mp4', kind: 'video' }],
    status: 'pending',
    reason: null,
    eligibleFrom: null,
    target: null,
    reviewerId: null,
    reviewerName: null,
    reviewedAt: null,
    lockedAt: null,
    lockToken: null,
    cardMessageId: '930000000000000100',
    cardSynced: true,
  },
  {
    id: 'proof-3',
    challengeId: 'ch-vitesse',
    threadId: '930000000000000002',
    messageId: '930000000000000080',
    userId: 'u-lina',
    userName: 'Lina',
    postedAt: new Date('2026-12-19T17:30:00Z'),
    day: '2026-12-19',
    attachments: [{ url: 'https://discord.com', name: '102kmh.png', kind: 'image' }],
    status: 'validated',
    reason: null,
    eligibleFrom: null,
    target: 100,
    reviewerId: 'u-admin',
    reviewerName: 'Grimpeur',
    reviewedAt: new Date('2026-12-19T17:42:00Z'),
    lockedAt: null,
    lockToken: null,
    cardMessageId: '930000000000000081',
    cardSynced: true,
  },
];

const NAMES: Record<string, string> = { 'u-emma': 'Emma', 'u-hugo': 'Hugo', 'u-lina': 'Lina', 'u-malo': 'Malo', 'u-admin': 'Grimpeur' };

function challengeList(): ChallengeListView {
  return {
    defaults: CHALLENGE_DEFAULTS,
    challenges: challengesStore.map(c => ({
      id: c.id,
      title: c.title,
      status: c.status,
      unit: c.unit,
      finalTarget: c.finalTarget,
      state: c.state,
      contributions: c.contributions.length,
      channel: c.discord.channelId ? '#🏁・challenges' : null,
      lastError: c.discord.lastError,
      createdAt: c.createdAt,
    })),
  };
}

function challengeDetail(id: string): ChallengeDetailsView {
  const challenge = challengesStore.find(c => c.id === id);
  if (!challenge) throw new Error('Défi introuvable');
  const mapProof = (p: (typeof proofsStore)[number]) => ({ ...p, link: `https://discord.com/channels/0/${p.threadId}/${p.messageId}` });
  const related = proofsStore.filter(p => p.challengeId === id);
  const byUser = new Map<string, { userId: string; name: string; tiers: number; earned: number }>();
  for (const contribution of challenge.contributions) {
    const entry = byUser.get(contribution.userId) ?? { userId: contribution.userId, name: NAMES[contribution.userId] ?? contribution.userId, tiers: 0, earned: 0 };
    entry.tiers += 1;
    if (contribution.reward.status === 'paid') entry.earned += contribution.reward.amount;
    byUser.set(contribution.userId, entry);
  }
  return {
    challenge: { ...challenge, channel: challenge.discord.channelId ? '#🏁・challenges' : null },
    threadLink: challenge.discord.threadId ? `https://discord.com/channels/0/${challenge.discord.threadId}` : null,
    queue: related.filter(p => p.status === 'pending' || p.status === 'validating').map(mapProof),
    recentProofs: related.slice(0, 12).map(mapProof),
    members: [...byUser.values()].sort((a, b) => b.tiers - a.tiers),
    rewardsToCheck: [],
    rewardsFailed: [],
    unsyncedCards: 0,
    moderation: { active: challenge.proofOnlyThread, missingPermission: false },
  };
}

let forumPosts: Record<string, RlForumPostView[]> = {
  [FORUM_RL]: [
    { id: POST_RL_TOURN, name: '🏅 Tournois Europe', archived: false },
    { id: POST_RL_SHOP, name: '🛒 Boutique du jour', archived: false },
  ],
};

let rlSettings: RocketLeagueSettingsView = {
  enabled: true,
  channelId: POST_RL_TOURN,
  roleId: ROLE_RL,
  modes: ['Soccar', 'Hoops'],
  teamSizes: [2, 3],
  shopEnabled: true,
  shopChannelId: POST_RL_SHOP,
  shopPostTime: '21:05',
  podiumEnabled: true,
  podiumChannelId: CH_GENERAL,
  podiumMinWins: 5,
  podiumRewards: { wins: [30, 20, 10], mmr: [30, 20, 10], mvp: [25, 15, 10] },
  rankRolesEnabled: true,
  rankRoles: [
    { group: 'champion', roleId: ROLE_CHAMP },
    { group: 'gc', roleId: ROLE_GC },
  ],
};

function rlChannelReport(id: string | null) {
  if (!id) return null;
  for (const [forumId, posts] of Object.entries(forumPosts)) {
    const post = posts.find(p => p.id === id);
    if (post) return { id: post.id, name: post.name, kind: 'thread' as const, parentId: forumId, archived: post.archived, problem: null };
  }
  const channel = guildMeta.channels.find(c => c.id === id);
  if (channel) return { id: channel.id, name: channel.name, kind: 'text' as const, parentId: null, archived: false, problem: null };
  return { id, name: null, kind: 'missing' as const, parentId: null, archived: false, problem: 'Salon introuvable' };
}

function rlOverview(): RocketLeagueOverview {
  const now = Date.now();
  return {
    tokenConfigured: true,
    channels: {
      reminders: rlChannelReport(rlSettings.channelId),
      shop: rlChannelReport(rlSettings.shopChannelId),
      podium: rlChannelReport(rlSettings.podiumChannelId),
    },
    ranks: {
      linked: 14,
      groups: [
        { id: 'bronze', label: 'Bronze', color: '#cd7f32' },
        { id: 'silver', label: 'Argent', color: '#c0c0c0' },
        { id: 'gold', label: 'Or', color: '#f5c542' },
        { id: 'platinum', label: 'Platine', color: '#45d0e8' },
        { id: 'diamond', label: 'Diamant', color: '#4c7dff' },
        { id: 'champion', label: 'Champion', color: '#b85cff' },
        { id: 'gc', label: 'Grand Champion', color: '#ff4d6d' },
        { id: 'ssl', label: 'Supersonic Legend', color: '#f8fafc' },
      ],
      roles: { syncedAt: new Date(now - 3 * 3600_000).toISOString(), changed: 2, problem: null },
      lastPodium: { week: '2026-W50', participants: 11, postedAt: new Date(now - 5 * 86_400_000).toISOString(), postAttempts: 1 },
    },
    lastSync: { at: new Date(now - 2 * 3600_000).toISOString(), outcome: 'synced', error: null, estimatedAdded: 0 },
    syncTimes: ['09:30', '15:30', '21:30'],
    nextSync: new Date(now + 4 * 3600_000).toISOString(),
    upcoming: [
      { id: 't1', title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, startsAt: new Date(now + 5 * 3600_000).toISOString(), estimated: false, participants: 4, secondChanceParticipants: 1, announced: false },
      { id: 't2', title: '3v3 Soccar', mode: 'Soccar', teamSize: 3, startsAt: new Date(now + 8 * 3600_000).toISOString(), estimated: false, participants: 6, secondChanceParticipants: 2, announced: false },
      { id: 't3', title: '2v2 Hoops', mode: 'Hoops', teamSize: 2, startsAt: new Date(now + 11 * 3600_000).toISOString(), estimated: true, participants: 0, secondChanceParticipants: null, announced: false },
    ],
    knownModes: ['Dropshot', 'Hoops', 'Rumble', 'Snow Day', 'Soccar'],
    teamSizes: [2, 3],
  };
}

export async function previewAdminCall(method: AdminMethod, path: string, body?: unknown): Promise<unknown> {
  const payload = (body ?? {}) as Record<string, unknown>;

  if (method === 'GET' && path === '/guild/meta') return structuredClone(guildMeta);
  if (method === 'POST' && path === '/guild/channels') {
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Nom de channel requis');
    const created = { id: String(Date.now()), name };
    if (payload.type === 'forum') guildMeta.forums.push(created);
    else guildMeta.channels.push(created);
    return created;
  }

  if (method === 'GET' && path === '/refuge/config') return refugeSnapshot();
  if (method === 'PUT' && path === '/refuge/config') {
    refugeConfig = { ...refugeConfig, ...(payload as Partial<RefugeSettings>) };
    refugePanel = { ...refugePanel, channelId: refugeConfig.panelChannelId, upToDate: true };
    return { ...refugeSnapshot(), panelSync: { outcome: refugePanel.published ? 'updated' : 'none' } };
  }
  if (method === 'POST' && path === '/refuge/panel/publish') {
    if (!refugeConfig.panelChannelId) throw new Error('Choisis un salon pour le panneau avant de publier');
    const outcome = refugePanel.published ? 'updated' : 'created';
    refugePanel = { published: true, channelId: refugeConfig.panelChannelId, messageId: refugePanel.messageId ?? '910000000000000002', upToDate: true };
    return { outcome, ...refugeSnapshot() };
  }
  if (method === 'DELETE' && path === '/refuge/panel') {
    const removed = refugePanel.published;
    refugePanel = { published: false, channelId: null, messageId: null, upToDate: false };
    return { removed, ...refugeSnapshot() };
  }

  if (method === 'GET' && path === '/christmas-gift') return christmasGiftView();
  if (method === 'POST' && path === '/christmas-gift/publish') {
    if (!refugeConfig.panelChannelId) throw new Error('Aucun salon n’est réglé pour Le Refuge.');
    const outcome = christmasGiftMessageId ? 'updated' : 'created';
    christmasGiftMessageId ??= '930000000000000002';
    return { outcome, ...christmasGiftView() };
  }
  if (method === 'DELETE' && path === '/christmas-gift') {
    const removed = christmasGiftMessageId !== null;
    christmasGiftMessageId = null;
    return { removed, ...christmasGiftView() };
  }

  if (method === 'GET' && path === '/games-hub/config') return gamesHubSnapshot();
  if (method === 'PUT' && path === '/games-hub/config') {
    hubConfig = { ...hubConfig, ...(payload as Partial<GamesHubSettings>), channelId: (payload.channelId as string | null) ?? null };
    return { ...gamesHubSnapshot(), panelSync: { outcome: hubConfig.channelId && hubPanel.published ? 'updated' : 'none' } };
  }
  if (method === 'POST' && path === '/games-hub/panel/publish') {
    if (!hubConfig.channelId) throw new Error('Choisis un salon avant de publier le panneau');
    const outcome = hubPanel.published ? 'updated' : 'created';
    hubPanel = { published: true, channelId: hubConfig.channelId, messageId: hubPanel.messageId ?? '920000000000000002' };
    return { outcome, ...gamesHubSnapshot() };
  }
  if (method === 'POST' && path === '/games-hub/clean') {
    return {
      ...gamesHubSnapshot(),
      cleanup: { scanned: 18, deleted: 16, kept: 2, failed: 0, stoppedBy: null },
      panelOutcome: 'updated',
      summary: '16 messages supprimés, 2 conservés (panneau et épinglés).',
    };
  }

  if (method === 'GET' && path === '/challenges') return challengeList();
  if (method === 'POST' && path === '/challenges/preview') {
    const title = String(payload.title || 'Nouveau relais');
    const unit = String(payload.unit || 'pts');
    const preview: ChallengePreviewView = {
      plan: `Départ à **${payload.firstTarget ?? 50} ${unit}**, +${payload.increment ?? 10} par palier.`,
      header: { accent: 0x5865f2, blocks: [`## 🏁 ${title}`, String(payload.rules || 'Règles du défi.')], buttons: [] },
      proofCard: {
        accent: 0xf59e0b,
        blocks: ['**Preuve en attente** — déposée par <@Malo>'],
        buttons: [
          { id: 'v', label: 'Valider', style: 'success' },
          { id: 'r', label: 'Refuser', style: 'danger' },
        ],
      },
      recap: { accent: 0x22c55e, blocks: [`### Récap quotidien — ${title}`, '1 palier validé aujourd’hui.'], buttons: [] },
      finalRecap: payload.finalTarget ? { accent: 0xa78bfa, blocks: [`### 🏁 Relais terminé — ${title}`, `Cible finale ${payload.finalTarget} ${unit} atteinte !`], buttons: [] } : null,
      milestoneRecap: Array.isArray(payload.milestones) && payload.milestones.length > 0
        ? { accent: 0xfbbf24, blocks: ['### 🎁 Palier collectif atteint', 'Les primes seront versées aux contributeurs.'], buttons: [] }
        : null,
    };
    return preview;
  }
  if (method === 'POST' && path === '/challenges') {
    const title = String(payload.title ?? '').trim();
    if (!title) throw new Error('Intitulé requis');
    const created: ChallengeRecord = {
      ...structuredClone(challengesStore[1]),
      id: `ch-${Date.now()}`,
      title,
      rules: String(payload.rules ?? ''),
      unit: String(payload.unit ?? ''),
      firstTarget: Number(payload.firstTarget ?? 10),
      finalTarget: payload.finalTarget === '' || payload.finalTarget === null ? null : Number(payload.finalTarget),
      increment: Number(payload.increment ?? 5),
      resetAfterMissedDays: Number(payload.resetAfterMissedDays ?? 2),
      playerCooldownDays: Number(payload.playerCooldownDays ?? 2),
      recapTime: String(payload.recapTime ?? '21:00'),
      rewardAmount: Number(payload.rewardAmount ?? 25),
      allowSelfValidation: Boolean(payload.allowSelfValidation),
      validatorRoleId: payload.validatorRoleId ? String(payload.validatorRoleId) : null,
      proofOnlyThread: Boolean(payload.proofOnlyThread),
      status: 'draft',
      createdAt: new Date(),
    };
    challengesStore = [created, ...challengesStore];
    return created;
  }

  const proofReview = path.match(/^\/challenges\/proofs\/([^/]+)\/review$/);
  if (method === 'POST' && proofReview) {
    const proofId = decodeURIComponent(proofReview[1]);
    const proof = proofsStore.find(p => p.id === proofId);
    if (!proof || proof.status !== 'pending') throw new Error('Cette preuve a déjà été traitée');
    const action = payload.action === 'validate' ? 'validated' : 'refused';
    proof.status = action;
    proof.reviewerId = 'u-admin';
    proof.reviewerName = 'Grimpeur';
    proof.reviewedAt = new Date();
    const challenge = challengesStore.find(c => c.id === proof.challengeId);
    if (action === 'validated' && challenge) {
      proof.target = challenge.state.currentTarget;
      challenge.state.streak += 1;
      challenge.state.recordTarget = Math.max(challenge.state.recordTarget ?? 0, challenge.state.currentTarget);
      challenge.state.currentTarget += challenge.increment;
      challenge.contributions.push({
        proofId: proof.id,
        userId: proof.userId,
        day: proof.day,
        target: proof.target,
        reviewerId: 'u-admin',
        validatedAt: new Date(),
        reward: { amount: challenge.rewardAmount, status: 'pending', claimedAt: null, paidAt: null, error: null },
      });
    }
    return { ok: true, message: action === 'validated' ? `Preuve de @${proof.userName} validée.` : `Preuve de @${proof.userName} refusée.` };
  }

  const challengeMatch = path.match(/^\/challenges\/([^/]+)(?:\/(.+))?$/);
  if (challengeMatch) {
    const id = decodeURIComponent(challengeMatch[1]);
    const action = challengeMatch[2];
    const current = challengesStore.find(c => c.id === id);
    if (!current) throw new Error('Défi introuvable');
    if (method === 'GET' && !action) return challengeDetail(id);
    if (method === 'POST' && action === 'changes') return { changes: [`**Intitulé** : ${String(payload.title ?? current.title)}`] };
    if (method === 'PUT' && !action) {
      Object.assign(current, {
        title: String(payload.title ?? current.title),
        rules: String(payload.rules ?? current.rules),
        recapTime: String(payload.recapTime ?? current.recapTime),
        rewardAmount: Number(payload.rewardAmount ?? current.rewardAmount),
        allowSelfValidation: Boolean(payload.allowSelfValidation),
        proofOnlyThread: Boolean(payload.proofOnlyThread),
      });
      return current;
    }
    if (method === 'DELETE' && !action) {
      challengesStore = challengesStore.filter(c => c.id !== id);
      return true;
    }
    if (method === 'POST' && action === 'publish') {
      current.status = 'published';
      current.discord.channelId = CH_CHALLENGES;
      current.discord.threadId = `9300000000${Date.now()}`;
      return current;
    }
    if (method === 'POST' && action === 'close') {
      current.status = 'closed';
      return current;
    }
    if (method === 'POST' && action === 'resync') return current;
    if (method === 'POST' && action?.startsWith('rewards/')) return current;
  }

  if (method === 'GET' && path === '/rocket-league') return rlOverview();
  if (method === 'GET' && path === '/rocket-league/settings') return structuredClone(rlSettings);
  if (method === 'PUT' && path === '/rocket-league/settings') {
    rlSettings = { ...rlSettings, ...(payload as Partial<RocketLeagueSettingsView>) };
    return structuredClone(rlSettings);
  }
  const forumMatch = path.match(/^\/rocket-league\/forums\/([^/]+)\/posts$/);
  if (forumMatch) {
    const forumId = decodeURIComponent(forumMatch[1]);
    if (method === 'GET') return structuredClone(forumPosts[forumId] ?? []);
    if (method === 'POST') {
      const created: RlForumPostView = { id: String(Date.now()), name: String(payload.title || '🚀 Rocket League'), archived: false };
      forumPosts[forumId] = [...(forumPosts[forumId] ?? []), created];
      return created;
    }
  }
  if (method === 'POST' && path === '/rocket-league/shop/publish') return { ok: true };
  if (method === 'POST' && path === '/rocket-league/test/announce') return { ok: true, title: '[TEST] 2v2 Soccar', basedOn: '2v2 Soccar', fictiveSecondChance: false };
  if (method === 'POST' && path === '/rocket-league/podium/test') return { ok: true, participants: 11 };
  if (method === 'POST' && path === '/rocket-league/ranks/sync-roles') return { ok: true, changed: 2, problem: null };

  const parity = previewParityCall(method, path, body);
  if (parity !== undefined) return parity;

  const tcg = previewTcgCall(method, path, body);
  if (tcg !== undefined) return tcg;

  throw new Error(`Aperçu indisponible pour ${method} ${path}`);
}
