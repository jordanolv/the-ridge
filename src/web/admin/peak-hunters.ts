import type { BotClient } from '../../bot/client';
import { PeakHuntersConfigRepository } from '../../features/peak-hunters/repositories/peak-hunters-config.repository';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import { MountainService } from '../../features/peak-hunters/services/mountain.service';
import { SpawnService } from '../../features/peak-hunters/services/spawn.service';
import { tcgGateway } from '../../shared/tcg';
import type { AdminPeakHuntersView, AdminResult, ExpeditionTier } from './admin-parity.types';

const TIERS: readonly ExpeditionTier[] = ['sentier', 'falaise', 'sommet'];

function channelName(client: BotClient, channelId?: string | null): string | null {
  if (!channelId) return null;
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const channel = guild?.channels.cache.get(channelId);
  return channel ? `#${channel.name}` : `(inconnu : ${channelId})`;
}

export async function loadPeakHuntersState(client: BotClient): Promise<AdminPeakHuntersView> {
  const config = await PeakHuntersConfigRepository.get();
  const now = Date.now();
  const schedule = (config?.spawnSchedule ?? []).map((d) => new Date(d));
  return {
    enabled: config?.enabled ?? false,
    spawnChannel: channelName(client, config?.spawnChannelId),
    notificationChannel: channelName(client, config?.notificationChannelId),
    raidChannel: channelName(client, config?.raidChannelId),
    mountainsCount: MountainService.count,
    dailyMountain: config?.dailyMountain ?? null,
    spawnsToday: schedule.length,
    nextSpawns: schedule.filter((d) => d.getTime() > now).map((d) => d.toISOString()),
    activeSpawns: Object.keys(config?.activeChannelMountains ?? {}).length,
  };
}

export async function togglePeakHunters(): Promise<{ ok: true; enabled: boolean }> {
  const config = await PeakHuntersConfigRepository.getOrCreate();
  config.enabled = !config.enabled;
  await config.save();
  return { ok: true, enabled: config.enabled };
}

export async function forcePeakHuntersSpawn(client: BotClient): Promise<AdminResult> {
  const config = await PeakHuntersConfigRepository.get();
  if (!config?.spawnChannelId) return { ok: false, status: 409, error: 'Aucun channel de spawn configuré' };
  if (await tcgGateway.peakHuntersRetired()) return { ok: false, status: 409, error: 'Peak Hunters est désactivé depuis la bascule vers le TCG' };
  await SpawnService.doSpawn(client);
  return { ok: true, data: { ok: true } };
}

export async function givePeakHuntersExpeditions(rawTier: unknown, rawAmount: unknown): Promise<AdminResult<{ ok: true; count: number }>> {
  if (await tcgGateway.peakHuntersRetired()) return { ok: false, status: 409, error: 'Peak Hunters est désactivé depuis la bascule vers le TCG' };
  const tier = String(rawTier ?? '');
  if (!TIERS.includes(tier as ExpeditionTier)) return { ok: false, status: 400, error: 'Palier inconnu' };
  const amount = parseInt(String(rawAmount), 10);
  if (!Number.isFinite(amount) || amount < 1 || amount > 999) {
    return { ok: false, status: 400, error: 'Quantité : entre 1 et 999' };
  }
  const count = await UserMountainsRepository.addExpeditionsToAll(amount, tier as ExpeditionTier);
  return { ok: true, data: { ok: true, count } };
}
