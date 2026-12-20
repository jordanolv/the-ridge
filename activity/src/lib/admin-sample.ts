import type { ActivityAdminOverview, DashboardLogEntry, DashboardLogPage } from '../../../src/features/activity/admin.types';
import type { AdminLogQuery } from './admin-api';

const MINUTE = 60_000;

export function sampleAdminOverview(): ActivityAdminOverview {
  return {
    guild: { name: 'The Ridge', memberCount: 1284 },
    userCount: 1112,
    totals: {
      totalMsg: 482_913,
      voiceTime: 9_842_400,
      totalDailies: 18_204,
      activityPoints: 1_204_550,
    },
    topActivity: [
      {
        name: 'Grimpeur',
        activityPoints: 48_210,
        totalMsg: 9_812,
        voiceTime: 402_000,
      },
      {
        name: 'Emma',
        activityPoints: 41_980,
        totalMsg: 7_450,
        voiceTime: 351_200,
      },
      {
        name: 'Hugo',
        activityPoints: 35_002,
        totalMsg: 12_031,
        voiceTime: 198_400,
      },
      {
        name: 'Lina',
        activityPoints: 29_874,
        totalMsg: 4_208,
        voiceTime: 288_900,
      },
      {
        name: 'Malo',
        activityPoints: 22_140,
        totalMsg: 3_377,
        voiceTime: 170_300,
      },
    ],
    health: {
      status: 'ok',
      checkedAt: new Date().toISOString(),
      discord: {
        ready: true,
        pingMs: 42,
        uptimeMs: 3 * 86_400_000 + 5 * 3_600_000,
        guilds: 1,
      },
      database: { state: 'connected' },
      process: {
        uptimeSeconds: 3 * 86_400 + 5 * 3600,
        memoryMb: 312,
        node: 'v22.12.0',
      },
      logs24h: { errors: 2, warnings: 7 },
    },
  };
}

const SAMPLE_LOGS: Omit<DashboardLogEntry, 'id' | 'createdAt'>[] = [
  {
    level: 'success',
    kind: 'app',
    feature: 'peak-hunters',
    title: 'Sommet apparu',
    message: 'Le Mont Blanc est apparu dans #🏔️・sommets.',
    userId: null,
    amount: null,
  },
  {
    level: 'info',
    kind: 'economy',
    feature: 'shop',
    title: 'Achat boutique',
    message: '@Emma a acheté Pack Épique (−1 200).',
    userId: '1',
    amount: -1200,
  },
  {
    level: 'warning',
    kind: 'app',
    feature: 'activity',
    title: 'Publication Activity différée',
    message: 'Le salon des packs ouverts dans l’Activity n’est pas configuré.',
    userId: null,
    amount: null,
  },
  {
    level: 'error',
    kind: 'app',
    feature: 'rocket-league',
    title: 'Prime indisponible',
    message: 'GetSchedule a répondu 503 ; nouvelle tentative au prochain créneau.',
    userId: null,
    amount: null,
  },
  {
    level: 'info',
    kind: 'member.join',
    feature: 'discord',
    title: 'Arrivée',
    message: '@Malo a rejoint le serveur.',
    userId: '2',
    amount: null,
  },
  {
    level: 'success',
    kind: 'economy',
    feature: 'daily',
    title: 'Daily',
    message: '@Hugo a récupéré son daily (série de 12 jours).',
    userId: '3',
    amount: 150,
  },
  {
    level: 'info',
    kind: 'dashboard',
    feature: 'dashboard',
    title: 'POST /api/admin/config/party',
    message: 'Dashboard : `POST /api/admin/config/party`',
    userId: null,
    amount: null,
  },
  {
    level: 'warning',
    kind: 'app',
    feature: 'refuge',
    title: 'Écho non publié',
    message: 'Le bot ne peut pas écrire dans #général.',
    userId: null,
    amount: null,
  },
];

export function sampleAdminLogs(query: AdminLogQuery): DashboardLogPage {
  const now = Date.now();
  const all = Array.from({ length: 24 }, (_, i) => ({
    ...SAMPLE_LOGS[i % SAMPLE_LOGS.length],
    id: `sample-${i}`,
    createdAt: new Date(now - (i * 47 + 3) * MINUTE).toISOString(),
  }));
  const before = query.before ? Date.parse(query.before) : Infinity;
  const logs = all.filter(log => (!query.level || log.level === query.level) && Date.parse(log.createdAt) < before).slice(0, query.limit ?? 50);
  return {
    logs,
    filters: {
      features: [...new Set(all.map(log => log.feature!))].sort(),
      kinds: [...new Set(all.map(log => log.kind!))].sort(),
    },
  };
}
