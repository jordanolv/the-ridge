import type { ArenaGame, ArenaMatchDetail, ArenaProfileRecord, ArenaSpotlight, ArenaSummary } from '../../../src/features/arena/arena.types';
import type { ArenaPlayerService } from '../../../src/features/arena/services/arena-player.service';
import { parsePreviewVariant, type ArenaPreviewVariant } from './arena-preview';
import { SAMPLE_HOME } from './sample';
import type { Session } from './session';

export class ArenaApiError extends Error {}

type Method = 'GET' | 'PUT' | 'POST';
type ServiceResult<T> = { ok: true; data: T } | { ok: false; message: string };

type PreviewFactory = (variant: ArenaPreviewVariant) => Promise<ArenaPlayerService>;

const PREVIEW_FACTORIES: Record<string, () => Promise<PreviewFactory>> = {
  'rocket-league': () => import('../components/arena/modules/rocket-league/preview').then(module => module.createRocketLeaguePreview as unknown as PreviewFactory),
};

const previews = new Map<string, Promise<ArenaPlayerService>>();

function previewService(discipline: string): Promise<ArenaPlayerService> {
  let preview = previews.get(discipline);
  if (!preview) {
    const factory = PREVIEW_FACTORIES[discipline];
    if (!factory) return Promise.reject(new ArenaApiError(`Discipline inconnue : ${discipline}`));
    preview = factory().then(create => create(parsePreviewVariant(window.location.hash.replace(/^#/, '') || undefined)));
    previews.set(discipline, preview);
  }
  return preview;
}

const previewMember = { id: SAMPLE_HOME.user.id, displayName: SAMPLE_HOME.user.displayName };

function unwrap<T>(result: ServiceResult<T>): T {
  if (!result.ok) throw new ArenaApiError(result.message);
  return result.data;
}

async function call<T>(session: Session, discipline: string, method: Method, path: string, body?: unknown): Promise<T> {
  if (session.mode !== 'discord') throw new Error('appel réservé à Discord');
  const headers: Record<string, string> = { Authorization: `Bearer ${session.accessToken}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/activity/arena/${encodeURIComponent(discipline)}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ArenaApiError(payload?.error ?? `Le serveur a répondu ${response.status}`);
  return payload as T;
}

export async function fetchArena<Profile>(session: Session, discipline: string): Promise<ArenaSummary<Profile>> {
  if (session.mode === 'preview') return (await previewService(discipline)).summary(previewMember) as Promise<ArenaSummary<Profile>>;
  return call(session, discipline, 'GET', '');
}

export async function fetchArenaSpotlight(session: Session, discipline: string): Promise<ArenaSpotlight | null> {
  if (session.mode === 'preview') return (await previewService(discipline)).spotlight(previewMember.id);
  return (await call<{ spotlight: ArenaSpotlight | null }>(session, discipline, 'GET', '/spotlight')).spotlight;
}

export async function saveArenaProfile<Profile>(session: Session, discipline: string, input: Profile): Promise<ArenaProfileRecord<Profile>> {
  if (session.mode === 'preview') return unwrap(await (await previewService(discipline)).saveProfile(previewMember, input)) as ArenaProfileRecord<Profile>;
  return call(session, discipline, 'PUT', '/profile', input);
}

export async function registerArena(session: Session, discipline: string, action: 'join' | 'leave'): Promise<{ registered: boolean; entrants: number }> {
  if (session.mode === 'preview') return unwrap(await (await previewService(discipline)).register(previewMember, action));
  return call(session, discipline, 'POST', '/registration', { action });
}

export async function setArenaSpoiler(session: Session, discipline: string, enabled: boolean): Promise<void> {
  if (session.mode === 'preview') return (await previewService(discipline)).setAntiSpoiler(previewMember.id, enabled);
  await call(session, discipline, 'PUT', '/spoiler', { enabled });
}

export type RevealTarget = { matchId: string; editionId?: string } | { all: true; editionId?: string } | { finalOf: string };

export async function revealArena(session: Session, discipline: string, target: RevealTarget): Promise<void> {
  if (session.mode === 'preview') {
    const service = await previewService(discipline);
    if ('all' in target) unwrap(await service.reveal(previewMember.id, 'all', target.editionId));
    else if ('matchId' in target) unwrap(await service.reveal(previewMember.id, { matchId: target.matchId }, target.editionId));
    else unwrap(await service.revealFinal(previewMember.id, target.finalOf));
    return;
  }
  await call(session, discipline, 'POST', '/reveal', target);
}

export async function concealArena(session: Session, discipline: string, editionId: string): Promise<void> {
  if (session.mode === 'preview') {
    unwrap(await (await previewService(discipline)).conceal(previewMember.id, editionId));
    return;
  }
  await call(session, discipline, 'POST', '/conceal', { editionId });
}

export async function fetchArenaMatch<Profile>(session: Session, discipline: string, matchId: string, editionId: string): Promise<ArenaMatchDetail<Profile, ArenaGame>> {
  if (session.mode === 'preview') return unwrap(await (await previewService(discipline)).matchDetail(previewMember.id, matchId, editionId)) as ArenaMatchDetail<Profile, ArenaGame>;
  return call(session, discipline, 'GET', `/matches/${encodeURIComponent(matchId)}?edition=${encodeURIComponent(editionId)}`);
}
