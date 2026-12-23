import type {
  KickoffMatchDetail,
  KickoffPlayerProfile,
  KickoffProfileInput,
  KickoffSpotlight,
  KickoffSummary,
} from '../../../src/features/kickoff/kickoff.types';
import type { KickoffPlayerService } from '../../../src/features/kickoff/services/kickoff-player.service';
import { createKickoffPreview, parsePreviewVariant } from './kickoff-sample';
import { SAMPLE_HOME } from './sample';
import type { Session } from './session';

export class KickoffApiError extends Error {}

type Method = 'GET' | 'PUT' | 'POST';
type ServiceResult<T> = { ok: true; data: T } | { ok: false; message: string };

let preview: Promise<KickoffPlayerService> | null = null;

function previewService(): Promise<KickoffPlayerService> {
  preview ??= createKickoffPreview(parsePreviewVariant(window.location.hash.replace(/^#/, '') || undefined));
  return preview;
}

const previewMember = { id: SAMPLE_HOME.user.id, displayName: SAMPLE_HOME.user.displayName };

function unwrap<T>(result: ServiceResult<T>): T {
  if (!result.ok) throw new KickoffApiError(result.message);
  return result.data;
}

async function call<T>(session: Session, method: Method, path: string, body?: unknown): Promise<T> {
  if (session.mode !== 'discord') throw new Error('appel réservé à Discord');
  const headers: Record<string, string> = { Authorization: `Bearer ${session.accessToken}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/activity/kickoff${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new KickoffApiError(payload?.error ?? `Le serveur a répondu ${response.status}`);
  return payload as T;
}

export async function fetchKickoff(session: Session): Promise<KickoffSummary> {
  if (session.mode === 'preview') return (await previewService()).summary(previewMember);
  return call(session, 'GET', '');
}

export async function fetchKickoffSpotlight(session: Session): Promise<KickoffSpotlight | null> {
  if (session.mode === 'preview') return (await previewService()).spotlight(previewMember.id);
  return (await call<{ spotlight: KickoffSpotlight | null }>(session, 'GET', '/spotlight')).spotlight;
}

export async function saveKickoffProfile(session: Session, input: KickoffProfileInput): Promise<KickoffPlayerProfile> {
  if (session.mode === 'preview') return unwrap(await (await previewService()).saveProfile(previewMember, input));
  return call(session, 'PUT', '/profile', input);
}

export async function registerKickoff(session: Session, action: 'join' | 'leave'): Promise<{ registered: boolean; entrants: number }> {
  if (session.mode === 'preview') return unwrap(await (await previewService()).register(previewMember, action));
  return call(session, 'POST', '/registration', { action });
}

export async function setKickoffSpoiler(session: Session, enabled: boolean): Promise<void> {
  if (session.mode === 'preview') return (await previewService()).setAntiSpoiler(previewMember.id, enabled);
  await call(session, 'PUT', '/spoiler', { enabled });
}

export type RevealTarget = { matchId: string; editionId?: string } | { all: true; editionId?: string } | { finalOf: string };

export async function revealKickoff(session: Session, target: RevealTarget): Promise<void> {
  if (session.mode === 'preview') {
    const service = await previewService();
    if ('all' in target) unwrap(await service.reveal(previewMember.id, 'all', target.editionId));
    else if ('matchId' in target) unwrap(await service.reveal(previewMember.id, { matchId: target.matchId }, target.editionId));
    else unwrap(await service.revealFinal(previewMember.id, target.finalOf));
    return;
  }
  await call(session, 'POST', '/reveal', target);
}

export async function fetchKickoffMatch(session: Session, matchId: string, editionId: string): Promise<KickoffMatchDetail> {
  if (session.mode === 'preview') return unwrap(await (await previewService()).matchDetail(previewMember.id, matchId, editionId));
  return call(session, 'GET', `/matches/${encodeURIComponent(matchId)}?edition=${encodeURIComponent(editionId)}`);
}
