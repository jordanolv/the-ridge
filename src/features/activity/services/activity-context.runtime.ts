import { DiscordAPIError, PermissionFlagsBits, type Client } from 'discord.js';
import { resolveActivityContext, type ActivityContextDeps, type ClaimedContext, type InstanceLookup, type ResolvedContext } from './activity-context';
import type { ActivityScope } from './launch-intents';

const INSTANCE_CACHE_MS = 15_000;

interface ActivityInstancePayload {
  location?: { guild_id?: string | null; channel_id?: string };
  users?: unknown;
}

const instances = new Map<string, { lookup: InstanceLookup; expiresAt: number }>();

function toLookup(payload: ActivityInstancePayload): InstanceLookup {
  const { location, users } = payload;
  if (!location?.channel_id || !Array.isArray(users) || !users.every(id => typeof id === 'string')) return { status: 'unavailable' };
  return { status: 'found', guildId: location.guild_id ?? null, channelId: location.channel_id, userIds: users };
}

/** Une route inconnue répond aussi 404, mais avec le code 0 : seule une instance inconnue porte un code d'erreur Discord. */
function lookupFailure(error: unknown): InstanceLookup {
  if (error instanceof DiscordAPIError && error.status === 404 && error.code !== 0) return { status: 'unknown' };
  return { status: 'unavailable' };
}

function remember(instanceId: string, lookup: InstanceLookup): void {
  const now = Date.now();
  for (const [id, entry] of instances) if (entry.expiresAt <= now) instances.delete(id);
  instances.set(instanceId, { lookup, expiresAt: now + INSTANCE_CACHE_MS });
}

async function lookupInstance(client: Client, instanceId: string, { fresh }: { fresh: boolean }): Promise<InstanceLookup> {
  const cached = instances.get(instanceId);
  if (!fresh && cached && cached.expiresAt > Date.now()) return cached.lookup;

  const applicationId = client.application?.id ?? process.env.DISCORD_CLIENT_ID;
  if (!applicationId) return { status: 'unavailable' };

  const lookup = await client.rest
    .get(`/applications/${applicationId}/activity-instances/${instanceId}`)
    .then(payload => toLookup(payload as ActivityInstancePayload))
    .catch(lookupFailure);
  if (lookup.status !== 'unavailable') remember(instanceId, lookup);
  return lookup;
}

async function canAccess(client: Client, userId: string, scope: ActivityScope): Promise<boolean> {
  const guild = client.guilds.cache.get(scope.guildId);
  if (!guild) return false;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return false;
  const channel = guild.channels.cache.get(scope.channelId) ?? (await guild.channels.fetch(scope.channelId).catch(() => null));
  return channel?.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel) ?? false;
}

export function activityContextDeps(client: Client): ActivityContextDeps {
  return {
    lookupInstance: (instanceId, options) => lookupInstance(client, instanceId, options),
    canAccess: (userId, scope) => canAccess(client, userId, scope),
  };
}

export function resolveActivityContextWith(client: Client, userId: string, claimed: ClaimedContext): Promise<ResolvedContext> {
  return resolveActivityContext(userId, claimed, activityContextDeps(client));
}
