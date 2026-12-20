import type { Guild } from 'discord.js';
import type { BotClient } from '../../bot/client';
import type { DashboardLogPage } from '../../features/activity/admin.types';
import BotLogModel from '../../shared/logs/bot-log.model';
import { renderMentions, type MentionNames } from '../logs-render';

export const MAX_LOG_LIMIT = 300;

export function clampInt(value: unknown, fallback: number, max: number): number {
  const n = parseInt(String(value), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionNames(guild?: Guild): MentionNames {
  return {
    users: new Map([...(guild?.members.cache ?? [])].map(([id, m]) => [id, m.displayName])),
    channels: new Map([...(guild?.channels.cache ?? [])].map(([id, c]) => [id, c.name])),
    roles: new Map([...(guild?.roles.cache ?? [])].map(([id, r]) => [id, r.name])),
  };
}

export function logFilter(query: Record<string, unknown>): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  for (const key of ['level', 'feature', 'kind', 'userId'] as const) {
    const value = query[key];
    if (typeof value === 'string' && value) filter[key] = value;
  }
  if (typeof query.q === 'string' && query.q.trim()) {
    filter.message = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
  }
  if (typeof query.before === 'string' && query.before) {
    const before = new Date(query.before);
    if (!Number.isNaN(before.getTime())) filter.createdAt = { $lt: before };
  }
  return filter;
}

export async function queryDashboardLogs(client: BotClient, query: Record<string, unknown>, defaultLimit = 100): Promise<DashboardLogPage> {
  const limit = clampInt(query.limit, defaultLimit, MAX_LOG_LIMIT);
  const [logs, features, kinds] = await Promise.all([
    BotLogModel.find(logFilter(query)).sort({ createdAt: -1 }).limit(limit).lean(),
    BotLogModel.distinct('feature'),
    BotLogModel.distinct('kind'),
  ]);

  const names = mentionNames(client.guilds.cache.get(process.env.GUILD_ID!));

  return {
    logs: logs.map((l: any) => ({
      id: String(l._id),
      createdAt: l.createdAt,
      level: l.level,
      kind: l.kind ?? null,
      feature: l.feature ?? null,
      title: l.title ?? null,
      message: renderMentions(l.message, names),
      userId: l.userId ?? null,
      amount: l.amount ?? null,
    })),
    filters: {
      features: (features as (string | null)[]).filter((f): f is string => Boolean(f)).sort(),
      kinds: (kinds as (string | null)[]).filter((k): k is string => Boolean(k)).sort(),
    },
  };
}
