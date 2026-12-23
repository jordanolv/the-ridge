import type { TcgBuyResult, TcgOpenResult, TcgPlayerSummary, TcgRecycleView, TcgWeeklyResult } from '../../../src/features/tcg/tcg.types';
import { getJson, postJson } from './http';
import type { Session } from './session';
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

export async function recycleTcgDuplicates(session: Session): Promise<TcgRecycleView> {
  if (session.mode === 'preview') return sampleRecycleTcgDuplicates();
  return postJson<TcgRecycleView>('/api/activity/tcg/duplicates/recycle', {}, session.accessToken);
}
