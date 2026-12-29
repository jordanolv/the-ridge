import type {
  MemberPhotosReviewDecision,
  MemberPhotosReviewDetail,
  MemberPhotosReviewList,
  MemberPhotosReviewVersion,
  MemberPhotosView,
} from '../../../src/features/member-photos/member-photos.types';
import { PhotosApiError } from './member-photos-error';
import { previewPhotosApi } from './member-photos-sample';
import type { Session } from './session';

const BASE = '/api/activity/photos';

export interface MemberPhotosApi {
  view(): Promise<MemberPhotosView>;
  upload(slot: number, file: Blob): Promise<MemberPhotosView>;
  removeAll(): Promise<MemberPhotosView>;
  ownPhotoUrl(slot: number, version: string): string;
  reviewList(): Promise<MemberPhotosReviewList>;
  reviewDetail(userId: string): Promise<MemberPhotosReviewDetail>;
  reviewPhotoUrl(userId: string, slot: number, version: string): string;
  decide(userId: string, decision: MemberPhotosReviewDecision, seen: MemberPhotosReviewVersion): Promise<MemberPhotosReviewDetail>;
}

function liveApi(accessToken: string): MemberPhotosApi {
  async function call<T>(method: string, path: string, body?: Blob | object): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
    if (body instanceof Blob) headers['Content-Type'] = body.type || 'application/octet-stream';
    else if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body instanceof Blob ? body : body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new PhotosApiError(payload?.error ?? `Le serveur a répondu ${response.status}`, response.status);
    return payload as T;
  }

  return {
    view: () => call('GET', ''),
    upload: (slot, file) => call('PUT', `/${slot}`, file),
    removeAll: () => call('DELETE', ''),
    ownPhotoUrl: (slot, version) => `${BASE}/${slot}/file?v=${version}`,
    reviewList: () => call('GET', '/review'),
    reviewDetail: userId => call('GET', `/review/${userId}`),
    reviewPhotoUrl: (userId, slot, version) => `${BASE}/review/${userId}/files/${slot}?v=${version}`,
    decide: (userId, decision, { generation, revision }) => call('POST', `/review/${userId}/decision`, { decision, generation, revision }),
  };
}

export const memberPhotosApi = (session: Session): MemberPhotosApi =>
  session.mode === 'preview' ? previewPhotosApi() : liveApi(session.accessToken);

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Une erreur est survenue, réessaie.');
