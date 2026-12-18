import type { ActivityLaunchTarget } from '../activity-views';

export const LAUNCH_INTENT_TTL_MS = 2 * 60_000;

export interface ActivityScope {
  guildId: string;
  channelId: string;
}

export interface LaunchIntent {
  readonly key: string;
  readonly target: ActivityLaunchTarget;
  readonly expiresAt: number;
}

const keyOf = (userId: string, scope: ActivityScope) => `${userId}:${scope.guildId}:${scope.channelId}`;

/**
 * La vue demandée par un clic, en attendant que l'Activity s'ouvre. Rangée par membre et par salon :
 * une Activity ne lit que l'intention de celui qui l'a authentifiée, dans le salon où elle tourne.
 */
export class LaunchIntentStore {
  private readonly intents = new Map<string, LaunchIntent>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs = LAUNCH_INTENT_TTL_MS,
  ) {}

  record(userId: string, scope: ActivityScope, target: ActivityLaunchTarget): LaunchIntent {
    this.sweep();
    const intent: LaunchIntent = { key: keyOf(userId, scope), target, expiresAt: this.now() + this.ttlMs };
    this.intents.set(intent.key, intent);
    return intent;
  }

  consume(userId: string, scope: ActivityScope): ActivityLaunchTarget | null {
    const key = keyOf(userId, scope);
    const intent = this.intents.get(key);
    if (!intent) return null;
    this.intents.delete(key);
    return intent.expiresAt > this.now() ? intent.target : null;
  }

  /** N'efface que cette intention-là : un clic plus récent dans le même salon reste en place. */
  discard(intent: LaunchIntent): void {
    if (this.intents.get(intent.key) === intent) this.intents.delete(intent.key);
  }

  private sweep(): void {
    const now = this.now();
    for (const [key, intent] of this.intents) if (intent.expiresAt <= now) this.intents.delete(key);
  }
}
