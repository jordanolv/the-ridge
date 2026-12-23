import type {
  TcgAlbumView,
  TcgBuyResult,
  TcgOpenResult,
  TcgPendingTradesView,
  TcgPlayerSummary,
  TcgRecycleView,
  TcgTradeResult,
  TcgTradesView,
  TcgWeeklyResult,
} from '../../../src/features/tcg/tcg.types';
import { getJson, postJson } from './http';
import type { Session } from './session';
import { sampleCounterTcgTrade, samplePendingTcgTrades, sampleProposeTcgTrade, sampleRecycleTcgSelection, sampleRespondTcgTrade, sampleTcgAlbum, sampleTcgTrades } from './tcg-trade-sample';
import { sampleBuyTcgBooster, sampleClaimTcgWeekly, sampleOpenTcgBooster, sampleRecycleTcgDuplicates, sampleTcgSummary } from './tcg-player-sample';

export type TcgBoosterSource = 'stock' | 'transition';

export async function fetchTcg(session: Session): Promise<TcgPlayerSummary> {
  if (session.mode === 'preview') return sampleTcgSummary();
  return getJson<TcgPlayerSummary>('/api/activity/tcg', session.accessToken);
}

export async function buyTcgBooster(session: Session, input: { boosterId: string; quantity: number; requestId: string }): Promise<TcgBuyResult> {
  if (session.mode === 'preview') return sampleBuyTcgBooster(input);
  return postJson<TcgBuyResult>('/api/activity/tcg/boosters/buy', input, session.accessToken);
}

export async function openTcgBooster(session: Session, input: { boosterId: string; source: TcgBoosterSource; requestId: string }): Promise<TcgOpenResult> {
  if (session.mode === 'preview') return sampleOpenTcgBooster(input);
  return postJson<TcgOpenResult>('/api/activity/tcg/boosters/open', input, session.accessToken);
}

export async function revealTcgOpening(session: Session, openingId: string): Promise<void> {
  if (session.mode === 'preview') return;
  await postJson(`/api/activity/tcg/openings/${encodeURIComponent(openingId)}/revealed`, {}, session.accessToken);
}

export async function claimTcgWeekly(session: Session): Promise<TcgWeeklyResult> {
  if (session.mode === 'preview') return sampleClaimTcgWeekly();
  return postJson<TcgWeeklyResult>('/api/activity/tcg/weekly/claim', {}, session.accessToken);
}

export async function recycleTcgDuplicates(session: Session, cardIds?: readonly string[]): Promise<TcgRecycleView> {
  if (session.mode === 'preview') return cardIds ? sampleRecycleTcgSelection(cardIds) : sampleRecycleTcgDuplicates();
  return postJson<TcgRecycleView>('/api/activity/tcg/duplicates/recycle', cardIds ? { cardIds } : {}, session.accessToken);
}

export type TcgTradeAction = 'accept' | 'refuse' | 'cancel';

export interface TcgTradeCards {
  requestId: string;
  offered: string[];
  requested: string[];
}

export async function fetchTcgAlbum(session: Session, userId?: string, counterTradeId?: string): Promise<TcgAlbumView> {
  if (session.mode === 'preview') return sampleTcgAlbum(userId);
  const params = new URLSearchParams();
  if (userId) params.set('userId', userId);
  if (counterTradeId) params.set('counter', counterTradeId);
  const query = params.toString() ? `?${params}` : '';
  return getJson<TcgAlbumView>(`/api/activity/tcg/album${query}`, session.accessToken);
}

export async function fetchTcgTrades(session: Session): Promise<TcgTradesView> {
  if (session.mode === 'preview') return sampleTcgTrades();
  return getJson<TcgTradesView>('/api/activity/tcg/trades', session.accessToken);
}

export async function fetchTcgPendingTrades(session: Session): Promise<TcgPendingTradesView> {
  if (session.mode === 'preview') return samplePendingTcgTrades();
  return getJson<TcgPendingTradesView>('/api/activity/tcg/trades/pending', session.accessToken);
}

export async function proposeTcgTrade(session: Session, input: TcgTradeCards & { toUserId: string }): Promise<TcgTradeResult> {
  if (session.mode === 'preview') return sampleProposeTcgTrade(input);
  return postJson<TcgTradeResult>('/api/activity/tcg/trades', input, session.accessToken);
}

export async function counterTcgTrade(session: Session, tradeId: string, input: TcgTradeCards): Promise<TcgTradeResult> {
  if (session.mode === 'preview') return sampleCounterTcgTrade(tradeId, input);
  return postJson<TcgTradeResult>(`/api/activity/tcg/trades/${encodeURIComponent(tradeId)}/counter`, input, session.accessToken);
}

export async function respondTcgTrade(session: Session, tradeId: string, action: TcgTradeAction): Promise<TcgTradeResult> {
  if (session.mode === 'preview') return sampleRespondTcgTrade(tradeId, action);
  return postJson<TcgTradeResult>(`/api/activity/tcg/trades/${encodeURIComponent(tradeId)}/${action}`, {}, session.accessToken);
}
