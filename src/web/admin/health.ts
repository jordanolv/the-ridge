import mongoose from 'mongoose';
import type { BotClient } from '../../bot/client';
import type { BotHealth, DatabaseState, HealthStatus } from '../../features/activity/admin.types';
import BotLogModel from '../../shared/logs/bot-log.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const SLOW_PING_MS = 400;

const DATABASE_STATES: Record<number, DatabaseState> = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

export function healthStatus(discord: BotHealth['discord'], database: DatabaseState): HealthStatus {
  if (!discord.ready || database === 'disconnected' || database === 'unknown') return 'down';
  if (database !== 'connected' || (discord.pingMs !== null && discord.pingMs > SLOW_PING_MS)) return 'degraded';
  return 'ok';
}

export async function loadBotHealth(client: BotClient, now = new Date()): Promise<BotHealth> {
  const since = new Date(now.getTime() - DAY_MS);
  const [errors, warnings] = await Promise.all(
    (['error', 'warning'] as const).map(level => BotLogModel.countDocuments({ level, createdAt: { $gte: since } }).catch(() => 0)),
  );

  const ping = client.ws.ping;
  const discord: BotHealth['discord'] = {
    ready: client.isReady(),
    pingMs: Number.isFinite(ping) && ping >= 0 ? Math.round(ping) : null,
    uptimeMs: client.uptime,
    guilds: client.guilds.cache.size,
  };
  const database = DATABASE_STATES[mongoose.connection.readyState] ?? 'unknown';

  return {
    status: healthStatus(discord, database),
    checkedAt: now.toISOString(),
    discord,
    database: { state: database },
    process: {
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      node: process.version,
    },
    logs24h: { errors, warnings },
  };
}
