import type {
  TcgAssetKind,
  TcgAssetUploadView,
  TcgBoosterInput,
  TcgBoosterView,
  TcgConfigInput,
  TcgConfigView,
  TcgTradeLogEntry,
  TcgOverlayInput,
  TcgCardInput,
  TcgCardView,
  TcgSetCardsView,
  TcgSetInput,
  TcgSetView,
  TcgTransitionPreview,
  TcgTransitionResult,
  TcgWorkshopView,
} from '../../../src/features/tcg/tcg.types';
import type { TcgStyleInput } from '../../../src/features/tcg/tcg-style';
import { AdminActionError, adminCall } from './admin-sections-api';
import type { Session } from './session';
import { previewTcgUpload } from './tcg-admin-preview';

async function uploadImage(session: Session, file: Blob, kind: TcgAssetKind): Promise<TcgAssetUploadView> {
  if (session.mode === 'preview') return previewTcgUpload(file, kind === 'overlay');
  const response = await fetch(`/api/activity/admin/tcg/assets?kind=${kind}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new AdminActionError(payload?.error ?? `Le serveur a répondu ${response.status}`, response.status);
  return payload as TcgAssetUploadView;
}

export function tcgAdminApi(session: Session) {
  return {
    workshop: () => adminCall<TcgWorkshopView>(session, 'GET', '/tcg'),
    createSet: (body: TcgSetInput) => adminCall<TcgSetView>(session, 'POST', '/tcg/sets', body),
    updateSet: (id: string, body: TcgSetInput) => adminCall<TcgSetView>(session, 'PUT', `/tcg/sets/${id}`, body),
    setCards: (id: string) => adminCall<TcgSetCardsView>(session, 'GET', `/tcg/sets/${id}/cards`),
    createCard: (setId: string, body: TcgCardInput) => adminCall<TcgCardView>(session, 'POST', `/tcg/sets/${setId}/cards`, body),
    updateCard: (id: string, body: TcgCardInput) => adminCall<TcgCardView>(session, 'PUT', `/tcg/cards/${id}`, body),
    deleteCard: (id: string) => adminCall<{ ok: true }>(session, 'DELETE', `/tcg/cards/${id}`),
    uploadImage: (file: Blob, kind: TcgAssetKind = 'illustration') => uploadImage(session, file, kind),
    saveOverlay: (body: TcgOverlayInput) => adminCall<TcgWorkshopView>(session, 'PUT', '/tcg/overlays', body),
    saveStyle: (body: TcgStyleInput) => adminCall<TcgWorkshopView>(session, 'PUT', '/tcg/styles', body),
    boosters: () => adminCall<TcgBoosterView[]>(session, 'GET', '/tcg/boosters'),
    createBooster: (body: TcgBoosterInput) => adminCall<TcgBoosterView>(session, 'POST', '/tcg/boosters', body),
    updateBooster: (id: string, body: TcgBoosterInput) => adminCall<TcgBoosterView>(session, 'PUT', `/tcg/boosters/${id}`, body),
    deleteBooster: (id: string) => adminCall<{ removed: true }>(session, 'DELETE', `/tcg/boosters/${id}`),
    tradeLog: () => adminCall<TcgTradeLogEntry[]>(session, 'GET', '/tcg/trades'),
    saveConfig: (body: TcgConfigInput) => adminCall<TcgConfigView>(session, 'PUT', '/tcg/config', body),
    transition: () => adminCall<TcgTransitionPreview>(session, 'GET', '/tcg/transition'),
    activate: () => adminCall<TcgTransitionResult>(session, 'POST', '/tcg/transition', { confirm: true }),
  };
}

export type TcgAdminApi = ReturnType<typeof tcgAdminApi>;
