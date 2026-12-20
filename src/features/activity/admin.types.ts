export interface DashboardOverview {
  guild: { name: string; memberCount: number } | null;
  userCount: number;
  totals: { totalMsg: number; voiceTime: number; totalDailies: number; activityPoints: number };
  topActivity: { name: string; activityPoints: number; totalMsg: number; voiceTime: number }[];
}

export type HealthStatus = 'ok' | 'degraded' | 'down';
export type DatabaseState = 'connected' | 'connecting' | 'disconnected' | 'disconnecting' | 'unknown';

export interface BotHealth {
  status: HealthStatus;
  checkedAt: string;
  discord: { ready: boolean; pingMs: number | null; uptimeMs: number | null; guilds: number };
  database: { state: DatabaseState };
  process: { uptimeSeconds: number; memoryMb: number; node: string };
  logs24h: { errors: number; warnings: number };
}

export interface ActivityAdminOverview extends DashboardOverview {
  health: BotHealth;
}

export type DashboardLogLevel = 'info' | 'success' | 'warning' | 'error';

export interface DashboardLogEntry {
  id: string;
  createdAt: string;
  level: DashboardLogLevel;
  kind: string | null;
  feature: string | null;
  title: string | null;
  message: string;
  userId: string | null;
  amount: number | null;
}

export interface DashboardLogPage {
  logs: DashboardLogEntry[];
  filters: { features: string[]; kinds: string[] };
}
