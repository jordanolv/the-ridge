import type {
  ChallengeDetailsView,
  ChallengeListView,
  ChallengePreviewView,
  ChallengeProofDecision,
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
import type { ChallengeRecord } from '../../../src/features/challenges/challenge.types';
import type { GamesHubSettings } from '../../../src/features/games-hub/games-hub.types';
import type { RefugeSettings } from '../../../src/features/refuge/refuge.types';
import { previewAdminCall } from './admin-sections-sample';
import type { Session } from './session';

export class AdminActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type AdminMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

async function adminCall<T>(session: Session, method: AdminMethod, path: string, body?: unknown): Promise<T> {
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

export function adminApi(session: Session) {
  const get = <T>(path: string) => adminCall<T>(session, 'GET', path);
  const send = <T>(method: AdminMethod, path: string, body?: unknown) => adminCall<T>(session, method, path, body);
  const challenge = (id: string) => `/challenges/${encodeURIComponent(id)}`;

  return {
    guildMeta: () => get<GuildMeta>('/guild/meta'),
    createChannel: (name: string, type: CreatableChannelType) => send<NamedOption>('POST', '/guild/channels', { name, type }),

    refuge: () => get<RefugeAdminSnapshot>('/refuge/config'),
    saveRefuge: (patch: RefugePatch) => send<RefugeSaveResult>('PUT', '/refuge/config', patch),
    publishRefugePanel: () => send<RefugePublishResult>('POST', '/refuge/panel/publish'),
    removeRefugePanel: () => send<RefugeRemoveResult>('DELETE', '/refuge/panel'),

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
  };
}

export type AdminApi = ReturnType<typeof adminApi>;

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
