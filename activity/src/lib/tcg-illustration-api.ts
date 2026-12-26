import { useEffect, useState } from 'react';
import type {
  TcgIllustrationAssignResult,
  TcgIllustrationCatalogInput,
  TcgIllustrationEstimate,
  TcgIllustrationFileView,
  TcgIllustrationItemView,
  TcgIllustrationLotInput,
  TcgIllustrationLotView,
  TcgIllustrationPlan,
  TcgIllustrationStudioView,
  TcgIllustrationSubjectInput,
  TcgIllustrationSubjectView,
} from '../../../src/features/tcg/tcg-illustration.types';
import { AdminActionError, adminCall, type AdminMethod } from './admin-sections-api';
import type { Session } from './session';
import { previewIllustrationCall } from './tcg-illustration-preview';

const BASE = '/tcg/illustrations';

function call<T>(session: Session, method: AdminMethod, path: string, body?: unknown): Promise<T> {
  if (session.mode === 'preview') return previewIllustrationCall(method, `${BASE}${path}`, body) as Promise<T>;
  return adminCall<T>(session, method, `${BASE}${path}`, body);
}

async function upload(session: Session, path: string, file: Blob): Promise<TcgIllustrationFileView> {
  if (session.mode === 'preview') return previewIllustrationCall('POST', `${BASE}${path}`, file) as Promise<TcgIllustrationFileView>;
  const response = await fetch(`/api/activity/admin${BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new AdminActionError(payload?.error ?? `Le serveur a répondu ${response.status}`, response.status);
  return payload as TcgIllustrationFileView;
}

export function tcgIllustrationApi(session: Session) {
  return {
    studio: () => call<TcgIllustrationStudioView>(session, 'GET', ''),
    saveCatalog: (body: TcgIllustrationCatalogInput) => call<TcgIllustrationStudioView>(session, 'PUT', '/catalog', body),
    addStyleReference: (file: Blob) => upload(session, '/style-references', file),
    removeStyleReference: (id: string) => call<{ removed: true }>(session, 'DELETE', `/style-references/${id}`),
    saveSubject: (body: TcgIllustrationSubjectInput) => call<TcgIllustrationSubjectView>(session, 'POST', '/subjects', body),
    addPhoto: (memberId: string, file: Blob) => upload(session, `/subjects/${memberId}/photos`, file),
    removePhoto: (memberId: string, id: string) => call<{ removed: true }>(session, 'DELETE', `/subjects/${memberId}/photos/${id}`),
    removeSubject: (memberId: string) => call<{ photosDeleted: number; candidatesDeleted: number; cardsToReview: string[] }>(session, 'DELETE', `/subjects/${memberId}`),
    estimate: (plan: TcgIllustrationPlan) => call<TcgIllustrationEstimate>(session, 'POST', '/estimate', { plan }),
    createLot: (body: TcgIllustrationLotInput) => call<TcgIllustrationLotView>(session, 'POST', '/lots', body),
    lot: (id: string) => call<TcgIllustrationLotView>(session, 'GET', `/lots/${id}`),
    cancelLot: (id: string) => call<TcgIllustrationLotView>(session, 'POST', `/lots/${id}/cancel`, {}),
    review: (itemId: string, decision: 'approve' | 'reject') => call<TcgIllustrationItemView>(session, 'POST', `/items/${itemId}/review`, { decision }),
    regenerationEstimate: (itemId: string) => call<TcgIllustrationEstimate>(session, 'GET', `/items/${itemId}/estimate`),
    regenerate: (itemId: string, attempt: number, expectedUsd: number) =>
      call<TcgIllustrationItemView>(session, 'POST', `/items/${itemId}/regenerate`, { attempt, confirm: true, expectedUsd }),
    assign: (itemId: string, cardId: string, confirmLive = false) =>
      call<TcgIllustrationAssignResult>(session, 'POST', `/items/${itemId}/assign`, { cardId, confirmLive }),
  };
}

export type TcgIllustrationApi = ReturnType<typeof tcgIllustrationApi>;

/** Les fichiers de l'atelier exigent le jeton admin : ils sont chargés en `fetch` puis montrés par une URL `blob:` locale. */
export function usePrivateImage(session: Session, url: string | null): string | null {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setSource(null);
    if (session.mode === 'preview') return setSource(url);
    let objectUrl: string | null = null;
    let cancelled = false;
    void fetch(url, { headers: { Authorization: `Bearer ${session.accessToken}` } })
      .then(response => (response.ok ? response.blob() : null))
      .then(blob => {
        if (!blob || cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [session, url]);
  return source;
}

export const formatUsd = (value: number) => `${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} $`;
