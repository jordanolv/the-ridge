import type { DailyClaimResult, DailyStatus } from '../../../src/features/activity/inventory.types';
import { getJson, postJson } from './http';
import { sampleClaimDaily, sampleDailyStatus } from './inventory-sample';
import type { Session } from './session';

export async function fetchDailyStatus(session: Session): Promise<DailyStatus> {
  if (session.mode === 'preview') return sampleDailyStatus();
  return getJson<DailyStatus>('/api/activity/daily', session.accessToken);
}

export async function claimDaily(session: Session): Promise<DailyClaimResult> {
  if (session.mode === 'preview') return sampleClaimDaily();
  return postJson<DailyClaimResult>('/api/activity/daily/claim', {}, session.accessToken);
}
