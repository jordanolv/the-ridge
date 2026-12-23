import type { ActivityScope } from './launch-intents';

export interface ClaimedContext {
  instanceId: unknown;
  guildId: unknown;
  channelId: unknown;
}

export type InstanceLookup =
  | { status: 'found'; guildId: string | null; channelId: string; userIds: string[] }
  | { status: 'unknown' }
  | { status: 'unavailable' };

export interface ActivityContextDeps {
  lookupInstance(instanceId: string, options: { fresh: boolean }): Promise<InstanceLookup>;
  canAccess(userId: string, scope: ActivityScope): Promise<boolean>;
}

export type ResolvedContext = { status: 'ok'; scope: ActivityScope; verified: boolean } | { status: 'denied' };

const DENIED: ResolvedContext = { status: 'denied' };
const INSTANCE_ID = /^[\w-]{1,100}$/;
const SNOWFLAKE = /^\d{17,20}$/;

const isSnowflake = (value: unknown): value is string => typeof value === 'string' && SNOWFLAKE.test(value);

/**
 * Où tourne cette Activity, et ce membre a-t-il le droit d'y être ? Le salon annoncé par le SDK ne
 * sert que si Discord ne répond pas sur l'instance ; dans tous les cas le membre doit appartenir au
 * serveur et voir le salon.
 */
export async function resolveActivityContext(userId: string, claimed: ClaimedContext, deps: ActivityContextDeps): Promise<ResolvedContext> {
  if (typeof claimed.instanceId !== 'string' || !INSTANCE_ID.test(claimed.instanceId)) return DENIED;

  let instance = await deps.lookupInstance(claimed.instanceId, { fresh: false });
  if (instance.status === 'found' && !instance.userIds.includes(userId)) {
    instance = await deps.lookupInstance(claimed.instanceId, { fresh: true });
  }

  let scope: ActivityScope;
  if (instance.status === 'unknown') return DENIED;
  if (instance.status === 'found') {
    if (!instance.userIds.includes(userId) || !instance.guildId) return DENIED;
    scope = { guildId: instance.guildId, channelId: instance.channelId };
  } else {
    if (!isSnowflake(claimed.guildId) || !isSnowflake(claimed.channelId)) return DENIED;
    scope = { guildId: claimed.guildId, channelId: claimed.channelId };
  }

  const allowed = await deps.canAccess(userId, scope).catch(() => false);
  return allowed ? { status: 'ok', scope, verified: instance.status === 'found' } : DENIED;
}
