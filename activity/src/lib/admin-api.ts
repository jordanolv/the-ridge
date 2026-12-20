import type { ActivityAdminOverview, DashboardLogLevel, DashboardLogPage } from '../../../src/features/activity/admin.types';
import { sampleAdminLogs, sampleAdminOverview } from './admin-sample';
import { getJson } from './http';
import type { Session } from './session';

export interface AdminLogQuery {
  level?: DashboardLogLevel;
  before?: string;
  limit?: number;
}

export async function fetchAdminOverview(session: Session): Promise<ActivityAdminOverview> {
  if (session.mode === 'preview') return sampleAdminOverview();
  return getJson<ActivityAdminOverview>('/api/activity/admin/overview', session.accessToken);
}

export async function fetchAdminLogs(session: Session, query: AdminLogQuery = {}): Promise<DashboardLogPage> {
  if (session.mode === 'preview') return sampleAdminLogs(query);
  const params = new URLSearchParams();
  if (query.level) params.set('level', query.level);
  if (query.before) params.set('before', query.before);
  if (query.limit) params.set('limit', String(query.limit));
  const search = params.toString();
  return getJson<DashboardLogPage>(`/api/activity/admin/logs${search ? `?${search}` : ''}`, session.accessToken);
}
