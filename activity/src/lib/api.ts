import type {
  ActivityLaunchContext,
  ChangelogSummary,
  CollectionSummary,
  ExpeditionsSummary,
  ExpeditionTierName,
  HomeSummary,
  LaunchExpeditionResult,
  OpenPackResult,
  PackTierInfo,
  PartiesSummary,
  ShopBuyResult,
  ShopSummary,
  StatsMembers,
  StatsPeriod,
  StatsSummary,
} from '../../../src/features/activity/activity.types';
import type { ActivityLaunchTarget } from '../../../src/features/activity/activity-views';
import type { AscensionFinishResult, AscensionLeaderboard, AscensionRunStart } from '../../../src/features/ascension/ascension.types';
import { getJson, postJson } from './http';
import {
  SAMPLE_ASCENSION_LEADERBOARD,
  sampleAscensionFinish,
  sampleAscensionStart,
  SAMPLE_CHANGELOG,
  sampleBuyShopItem,
  sampleCollection,
  sampleExpeditions,
  SAMPLE_HOME,
  sampleLaunchExpedition,
  SAMPLE_PACKS,
  SAMPLE_PARTIES,
  sampleShop,
  samplePackShow,
} from './sample';
import type { Session } from './session';
import { SAMPLE_STATS_MEMBERS, sampleStats } from './stats-sample';

export const avatarUrl = (userId: string) => `/api/activity/avatar/${userId}`;
export const brandUrl = (asset: 'logo' | 'background') => `/api/activity/brand/${asset}`;

/** L'aperçu n'a que des données d'exemple : `?as=admin` y affiche l'onglet Admin, sans rien demander au serveur. */
const PREVIEW_ROLE_PARAM = 'as';

export async function fetchHome(session: Session): Promise<HomeSummary> {
  if (session.mode === 'preview') {
    const isAdmin = new URLSearchParams(window.location.search).get(PREVIEW_ROLE_PARAM) === 'admin';
    return { ...SAMPLE_HOME, isAdmin };
  }
  return getJson<HomeSummary>('/api/activity/home', session.accessToken);
}

/** Hors Discord, l'URL fait office de bouton : `?view=packs` ouvre l'aperçu sur les packs. */
function previewLaunchTarget(): ActivityLaunchTarget | null {
  const { view, platform: _platform, [PREVIEW_ROLE_PARAM]: _role, ...params } = Object.fromEntries(new URLSearchParams(window.location.search));
  return view ? { view, params } : null;
}

/** Consomme la vue demandée par le bouton Discord de ce membre ; chaque appel la retire du serveur. */
export async function fetchLaunchTarget(session: Session): Promise<ActivityLaunchTarget | null> {
  if (session.mode === 'preview') return previewLaunchTarget();
  const query = new URLSearchParams({ instanceId: session.instanceId, guildId: session.guildId ?? '', channelId: session.channelId ?? '' });
  const { target } = await getJson<ActivityLaunchContext>(`/api/activity/launch-context?${query}`, session.accessToken);
  return target;
}

export async function fetchPacks(session: Session): Promise<PackTierInfo[]> {
  if (session.mode === 'preview') return SAMPLE_PACKS;
  return getJson<PackTierInfo[]>('/api/activity/packs', session.accessToken);
}

export async function openPack(session: Session, tier: ExpeditionTierName, requestId: string): Promise<OpenPackResult> {
  if (session.mode === 'preview') return { ok: true, show: samplePackShow(tier), packs: SAMPLE_PACKS };
  return postJson<OpenPackResult>('/api/activity/packs/open', { tier, requestId, instanceId: session.instanceId }, session.accessToken);
}

export async function revealPack(session: Session, openingId: string): Promise<void> {
  if (session.mode === 'preview') return;
  await postJson('/api/activity/packs/openings/' + encodeURIComponent(openingId) + '/revealed', {}, session.accessToken);
}

export async function fetchCollection(session: Session, userId?: string): Promise<CollectionSummary> {
  if (session.mode === 'preview') return sampleCollection(userId);
  const query = userId ? `?${new URLSearchParams({ userId })}` : '';
  return getJson<CollectionSummary>(`/api/activity/collection${query}`, session.accessToken);
}

export async function fetchStats(session: Session, filters: { userId: string; period: StatsPeriod }): Promise<StatsSummary> {
  if (session.mode === 'preview') return sampleStats(filters.userId, filters.period);
  return getJson<StatsSummary>(`/api/activity/stats?${new URLSearchParams(filters)}`, session.accessToken);
}

export async function fetchStatsMembers(session: Session): Promise<StatsMembers> {
  if (session.mode === 'preview') return SAMPLE_STATS_MEMBERS;
  return getJson<StatsMembers>('/api/activity/stats/members', session.accessToken);
}

export async function fetchParties(session: Session): Promise<PartiesSummary> {
  if (session.mode === 'preview') return SAMPLE_PARTIES;
  return getJson<PartiesSummary>('/api/activity/parties', session.accessToken);
}

export async function fetchChangelog(session: Session): Promise<ChangelogSummary> {
  if (session.mode === 'preview') return SAMPLE_CHANGELOG;
  return getJson<ChangelogSummary>('/api/activity/changelog', session.accessToken);
}

export async function fetchShop(session: Session): Promise<ShopSummary> {
  if (session.mode === 'preview') return sampleShop();
  return getJson<ShopSummary>('/api/activity/shop', session.accessToken);
}

export async function buyShopItem(
  session: Session,
  input: { itemId: string; variantId?: string; quantity: number; requestId: string },
): Promise<ShopBuyResult> {
  if (session.mode === 'preview') return sampleBuyShopItem(input);
  return postJson<ShopBuyResult>('/api/activity/shop/buy', input, session.accessToken);
}

export async function fetchExpeditions(session: Session): Promise<ExpeditionsSummary> {
  if (session.mode === 'preview') return sampleExpeditions();
  return getJson<ExpeditionsSummary>('/api/activity/expeditions', session.accessToken);
}

export async function launchExpedition(
  session: Session,
  tier: ExpeditionTierName,
  requestId: string,
  count = 1,
): Promise<LaunchExpeditionResult> {
  if (session.mode === 'preview') return sampleLaunchExpedition(tier, count);
  return postJson<LaunchExpeditionResult>('/api/activity/expeditions/launch', { tier, requestId, count }, session.accessToken);
}

export async function fetchAscensionLeaderboard(session: Session): Promise<AscensionLeaderboard> {
  if (session.mode === 'preview') return SAMPLE_ASCENSION_LEADERBOARD;
  return getJson<AscensionLeaderboard>('/api/activity/ascension/leaderboard', session.accessToken);
}

export async function startAscensionRun(session: Session): Promise<AscensionRunStart> {
  if (session.mode === 'preview') return sampleAscensionStart();
  return postJson<AscensionRunStart>('/api/activity/ascension/start', {}, session.accessToken);
}

export async function finishAscensionRun(session: Session, runId: string, run: { inputs: string; timeMs: number }): Promise<AscensionFinishResult> {
  if (session.mode === 'preview') return sampleAscensionFinish(run.timeMs);
  return postJson<AscensionFinishResult>('/api/activity/ascension/finish', { runId, inputs: run.inputs }, session.accessToken);
}
