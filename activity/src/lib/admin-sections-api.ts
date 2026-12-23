import type { DashboardLogLevel, DashboardLogPage } from '../../../src/features/activity/admin.types';
import type { ChallengeRecord } from '../../../src/features/challenges/challenge.types';
import type { GamesHubSettings } from '../../../src/features/games-hub/games-hub.types';
import type { RefugeSettings } from '../../../src/features/refuge/refuge.types';
import type {
  ActivityRolesView,
  AdminArcadeView,
  AdminChatGamingView,
  AdminFeatureKey,
  AdminFeaturesConfigView,
  AdminBingoAttemptsRepairView,
  AdminGameForumView,
  AdminPartyView,
  AdminPeakHuntersView,
  AdminPersonalityTestView,
  AdminQuizView,
  AdminUsersSort,
  AdminUsersView,
  AdminVoiceView,
  ArcadeGameKey,
  EconomyOverviewView,
  ExpeditionTier,
  PayrollConfigView,
  PayrollPreviewView,
} from '../../../src/web/admin/admin-parity.types';
import type {
  ChallengeDetailsView,
  ChallengeListView,
  ChallengePreviewView,
  ChallengeProofDecision,
  ChristmasGiftAdminView,
  ChristmasGiftPublishResult,
  ChristmasGiftRemoveResult,
  CreatableChannelType,
  GamesHubAdminSnapshot,
  GamesHubCleanResult,
  GamesHubPublishResult,
  GamesHubSaveResult,
  GuildMeta,
  NamedOption,
  RefugeAdminSnapshot,
  RefugePublishResult,
  RefugeRemoveResult,
  RefugeSaveResult,
  RlAnnounceTestResult,
  RlForumPostView,
  RlPodiumTestResult,
  RlRankRolesSyncResult,
  RocketLeagueOverview,
  RocketLeagueSettingsView,
} from '../../../src/web/admin/admin-sections.types';
import type { QuizReportActionResult, QuizReportsAdminView } from '../../../src/features/quiz/quiz-reports.types';
import { previewAdminCall } from './admin-sections-sample';
import type { Session } from './session';

export class AdminActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type AdminMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export async function adminCall<T>(session: Session, method: AdminMethod, path: string, body?: unknown): Promise<T> {
  if (session.mode === 'preview') return previewAdminCall(method, path, body) as Promise<T>;
  const headers: Record<string, string> = { Authorization: `Bearer ${session.accessToken}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/activity/admin${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new AdminActionError(payload?.error ?? `Le serveur a répondu ${response.status}`, response.status);
  return payload as T;
}

export type RefugePatch = Partial<RefugeSettings>;
export type ChallengeFormValues = Record<string, unknown>;
export type RocketLeagueSettingsPatch = Partial<RocketLeagueSettingsView>;

export interface FullLogQuery {
  level?: DashboardLogLevel | '';
  feature?: string;
  kind?: string;
  q?: string;
  before?: string;
  limit?: number;
}

export function adminApi(session: Session) {
  const get = <T>(path: string) => adminCall<T>(session, 'GET', path);
  const send = <T>(method: AdminMethod, path: string, body?: unknown) => adminCall<T>(session, method, path, body);
  const challenge = (id: string) => `/challenges/${encodeURIComponent(id)}`;
  const quizQuestion = (id: string) => `/quiz-reports/${encodeURIComponent(id)}`;

  return {
    guildMeta: () => get<GuildMeta>('/guild/meta'),
    createChannel: (name: string, type: CreatableChannelType) => send<NamedOption>('POST', '/guild/channels', { name, type }),

    refuge: () => get<RefugeAdminSnapshot>('/refuge/config'),
    saveRefuge: (patch: RefugePatch) => send<RefugeSaveResult>('PUT', '/refuge/config', patch),
    publishRefugePanel: () => send<RefugePublishResult>('POST', '/refuge/panel/publish'),
    removeRefugePanel: () => send<RefugeRemoveResult>('DELETE', '/refuge/panel'),

    christmasGift: () => get<ChristmasGiftAdminView>('/christmas-gift'),
    publishChristmasGift: () => send<ChristmasGiftPublishResult>('POST', '/christmas-gift/publish'),
    removeChristmasGift: () => send<ChristmasGiftRemoveResult>('DELETE', '/christmas-gift'),

    gamesHub: () => get<GamesHubAdminSnapshot>('/games-hub/config'),
    saveGamesHub: (settings: GamesHubSettings) => send<GamesHubSaveResult>('PUT', '/games-hub/config', settings),
    publishGamesHubPanel: () => send<GamesHubPublishResult>('POST', '/games-hub/panel/publish'),
    cleanGamesHub: () => send<GamesHubCleanResult>('POST', '/games-hub/clean'),

    challenges: () => get<ChallengeListView>('/challenges'),
    challenge: (id: string) => get<ChallengeDetailsView>(challenge(id)),
    previewChallenge: (values: ChallengeFormValues) => send<ChallengePreviewView>('POST', '/challenges/preview', values),
    createChallenge: (values: ChallengeFormValues) => send<ChallengeRecord>('POST', '/challenges', values),
    updateChallenge: (id: string, values: ChallengeFormValues) => send<ChallengeRecord>('PUT', challenge(id), values),
    challengeChanges: (id: string, values: ChallengeFormValues) => send<{ changes: string[] }>('POST', `${challenge(id)}/changes`, values),
    deleteChallenge: (id: string) => send<true>('DELETE', challenge(id)),
    publishChallenge: (id: string) => send<ChallengeRecord>('POST', `${challenge(id)}/publish`),
    closeChallenge: (id: string) => send<ChallengeRecord>('POST', `${challenge(id)}/close`),
    resyncChallenge: (id: string) => send<ChallengeRecord>('POST', `${challenge(id)}/resync`),
    resolveChallengeReward: (id: string, payoutId: string, paid: boolean) =>
      send<ChallengeRecord>('POST', `${challenge(id)}/rewards/${encodeURIComponent(payoutId)}/resolve`, { paid }),
    reviewProof: (proofId: string, action: ChallengeProofDecision) =>
      send<{ ok: true; message: string }>('POST', `/challenges/proofs/${encodeURIComponent(proofId)}/review`, { action }),

    rocketLeague: () => get<RocketLeagueOverview>('/rocket-league'),
    rocketLeagueSettings: () => get<RocketLeagueSettingsView>('/rocket-league/settings'),
    saveRocketLeagueSettings: (patch: RocketLeagueSettingsPatch) => send<RocketLeagueSettingsView>('PUT', '/rocket-league/settings', patch),
    forumPosts: (forumId: string) => get<RlForumPostView[]>(`/rocket-league/forums/${encodeURIComponent(forumId)}/posts`),
    createForumPost: (forumId: string, title: string) => send<RlForumPostView>('POST', `/rocket-league/forums/${encodeURIComponent(forumId)}/posts`, { title }),
    publishRlShop: () => send<{ ok: true }>('POST', '/rocket-league/shop/publish'),
    testRlAnnounce: () => send<RlAnnounceTestResult>('POST', '/rocket-league/test/announce'),
    testRlPodium: () => send<RlPodiumTestResult>('POST', '/rocket-league/podium/test'),
    syncRlRankRoles: () => send<RlRankRolesSyncResult>('POST', '/rocket-league/ranks/sync-roles'),

    logs: (query: FullLogQuery = {}) => {
      const params = new URLSearchParams();
      if (query.level) params.set('level', query.level);
      if (query.feature) params.set('feature', query.feature);
      if (query.kind) params.set('kind', query.kind);
      if (query.q?.trim()) params.set('q', query.q.trim());
      if (query.before) params.set('before', query.before);
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return get<DashboardLogPage>(`/logs${qs ? `?${qs}` : ''}`);
    },

    users: (sort: AdminUsersSort = 'activity', limit = 25) => get<AdminUsersView>(`/users?sort=${encodeURIComponent(sort)}&limit=${limit}`),
    economy: (days: number) => get<EconomyOverviewView>(`/economy?days=${days}`),
    payroll: () => get<PayrollConfigView>('/payroll'),
    savePayroll: (body: Record<string, unknown>) => send<{ ok: true }>('POST', '/payroll', body),
    previewPayroll: (params: { budgetPerActive: number; smicPercent: number; qualificationThreshold: number }) => {
      const qs = new URLSearchParams({
        budgetPerActive: String(params.budgetPerActive),
        smicPercent: String(params.smicPercent),
        qualificationThreshold: String(params.qualificationThreshold),
      });
      return get<PayrollPreviewView>(`/payroll/preview?${qs.toString()}`);
    },
    activityRoles: () => get<ActivityRolesView>('/activity-roles'),
    saveActivityRoles: (body: Record<string, unknown>) => send<{ ok: true }>('POST', '/activity-roles', body),
    runWeeklyRotation: () => send<{ ok: true }>('POST', '/activity-roles/run'),

    quiz: () => get<AdminQuizView>('/quiz'),
    repostQuiz: () => send<{ ok: true }>('POST', '/quiz/repost'),
    revealQuiz: () => send<{ ok: true }>('POST', '/quiz/reveal'),
    quizReports: () => get<QuizReportsAdminView>('/quiz-reports'),
    correctQuizQuestion: (questionId: string, body: { choice: string; catchUp: boolean; sessionId?: string }) =>
      send<QuizReportActionResult>('POST', `${quizQuestion(questionId)}/correct`, body),
    disableQuizQuestion: (questionId: string, sessionId?: string) =>
      send<QuizReportActionResult>('POST', `${quizQuestion(questionId)}/disable`, { sessionId }),
    ignoreQuizReports: (questionId: string) => send<QuizReportActionResult>('POST', `${quizQuestion(questionId)}/ignore`, {}),

    arcade: () => get<AdminArcadeView>('/arcade'),
    regenerateSchedule: () => send<{ ok: true }>('POST', '/arcade/schedule/generate'),
    previewRecap: () => send<{ ok: true }>('POST', '/arcade/recap/preview'),
    spawnBingo: () => send<{ ok: true }>('POST', '/arcade/bingo/spawn'),
    setBingoCooldown: (seconds: number) => send<{ ok: true; cooldownSeconds: number }>('POST', '/arcade/bingo/cooldown', { seconds }),
    previewBingoAttemptsRepair: () => get<AdminBingoAttemptsRepairView>('/arcade/bingo/attempts-repair'),
    applyBingoAttemptsRepair: (fixes: { userId: string; before: number }[]) =>
      send<AdminBingoAttemptsRepairView>('POST', '/arcade/bingo/attempts-repair', { apply: true, fixes }),
    spawnJustePrix: () => send<{ ok: true }>('POST', '/arcade/juste-prix/spawn'),
    spawnAvalanche: () => send<{ ok: true }>('POST', '/arcade/avalanche/spawn'),
    spawnEnigme: () => send<{ ok: true }>('POST', '/arcade/enigme/spawn'),
    resolveEnigme: () => send<{ ok: true }>('POST', '/arcade/enigme/resolve'),
    toggleAllArcade: (enabled: boolean) => send<{ ok: true; enabled: boolean }>('POST', '/arcade/toggle-all', { enabled }),
    toggleArcadeGame: (game: ArcadeGameKey) => send<{ ok: true; enabled: boolean }>('POST', '/arcade/toggle', { game }),
    gameForum: () => get<AdminGameForumView>('/game-forum'),
    setupGameForum: (body: { forumChannelId: string | null; announceChannelId: string | null; scheduleChannelId: string | null }) =>
      send<{ ok: true }>('POST', '/game-forum/setup', body),

    peakHunters: () => get<AdminPeakHuntersView>('/peak-hunters'),
    togglePeakHunters: () => send<{ ok: true; enabled: boolean }>('POST', '/peak-hunters/toggle'),
    spawnPeakHunters: () => send<{ ok: true }>('POST', '/peak-hunters/spawn'),
    giveExpeditions: (tier: ExpeditionTier, amount: number) => send<{ ok: true; count: number }>('POST', '/peak-hunters/give-expeditions', { tier, amount }),

    party: () => get<AdminPartyView>('/party'),
    createParty: (body: Record<string, unknown>) => send<{ ok: true }>('POST', '/party/events', body),
    startParty: (id: string) => send<{ ok: true }>('POST', `/party/events/${encodeURIComponent(id)}/start`),
    endParty: (id: string, body: { attendedIds: string[]; money: number; xp: number; expeditions: number }) =>
      send<{ ok: true }>('POST', `/party/events/${encodeURIComponent(id)}/end`, body),
    updatePartyImage: (id: string, image: string) => send<{ ok: true }>('POST', `/party/events/${encodeURIComponent(id)}/image`, { image }),
    deleteParty: (id: string) => send<{ ok: true }>('DELETE', `/party/events/${encodeURIComponent(id)}`),

    chatGaming: () => get<AdminChatGamingView>('/chat-gaming'),
    createChatGamingGame: (body: Record<string, unknown>) => send<{ ok: true }>('POST', '/chat-gaming/games', body),
    updateChatGamingGame: (id: string, body: Record<string, unknown>) => send<{ ok: true }>('PUT', `/chat-gaming/games/${encodeURIComponent(id)}`, body),
    deleteChatGamingGame: (id: string) => send<{ ok: true }>('DELETE', `/chat-gaming/games/${encodeURIComponent(id)}`),

    personalityTest: () => get<AdminPersonalityTestView>('/personality-test'),
    launchPersonalityTest: (subject: string) => send<{ ok: true }>('POST', '/personality-test/launch', { subject }),
    closePersonalityTest: (testId: string) => send<{ ok: true }>('POST', '/personality-test/close', { testId }),

    featuresConfig: () => get<AdminFeaturesConfigView>('/config'),
    saveFeatureConfig: (feature: AdminFeatureKey, body: Record<string, unknown>) => send<{ ok: true }>('POST', `/config/${encodeURIComponent(feature)}`, body),

    voice: () => get<AdminVoiceView>('/voice'),
    saveVoice: (body: { enabled?: boolean; notificationChannelId?: string }) => send<{ ok: true }>('POST', '/voice', body),
    addVoiceJoinChannel: (channelId: string) => send<{ ok: true }>('POST', '/voice/join-channels', { channelId }),
    removeVoiceJoinChannel: (id: string) => send<{ ok: true }>('DELETE', `/voice/join-channels/${encodeURIComponent(id)}`),
  };
}

export type AdminApi = ReturnType<typeof adminApi>;

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
