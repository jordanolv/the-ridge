import type { ActivityUser } from '../activity.types';

export const ACTIVITY_LAUNCH_LOG_KIND = 'activity.launch';
export const ACTIVITY_LAUNCH_LOG_COOLDOWN_MS = 60_000;

const IN_FLIGHT = Number.POSITIVE_INFINITY;
const SWEEP_THRESHOLD = 1_000;

export interface ActivityLaunchLogEntry {
  level: 'info';
  kind: typeof ACTIVITY_LAUNCH_LOG_KIND;
  feature: 'activity';
  title: 'Activity lancée';
  userId: string;
  message: string;
}

export interface ActivityLaunchLoggerDeps {
  identify: (accessToken: string) => Promise<ActivityUser | null>;
  record: (entry: ActivityLaunchLogEntry) => Promise<void>;
  now?: () => number;
  cooldownMs?: number;
}

export function activityLaunchLogEntry(user: ActivityUser): ActivityLaunchLogEntry {
  return {
    level: 'info',
    kind: ACTIVITY_LAUNCH_LOG_KIND,
    feature: 'activity',
    title: 'Activity lancée',
    userId: user.id,
    message: `<@${user.id}> a lancé l'Activity`,
  };
}

export class ActivityLaunchLogger {
  private readonly until = new Map<string, number>();
  private readonly now: () => number;
  private readonly cooldownMs: number;

  constructor(private readonly deps: ActivityLaunchLoggerDeps) {
    this.now = deps.now ?? Date.now;
    this.cooldownMs = deps.cooldownMs ?? ACTIVITY_LAUNCH_LOG_COOLDOWN_MS;
  }

  async logForToken(accessToken: string): Promise<boolean> {
    let user: ActivityUser | null;
    try {
      user = await this.deps.identify(accessToken);
    } catch {
      return false;
    }
    if (!user) return false;
    return this.logUser(user);
  }

  async logUser(user: ActivityUser): Promise<boolean> {
    const now = this.now();
    if ((this.until.get(user.id) ?? 0) > now) return false;
    if (this.until.size >= SWEEP_THRESHOLD) this.sweep(now);
    this.until.set(user.id, IN_FLIGHT);
    try {
      await this.deps.record(activityLaunchLogEntry(user));
      if (this.cooldownMs > 0) this.until.set(user.id, this.now() + this.cooldownMs);
      else this.until.delete(user.id);
      return true;
    } catch {
      this.until.delete(user.id);
      return false;
    }
  }

  private sweep(now: number): void {
    for (const [userId, until] of this.until) if (until <= now) this.until.delete(userId);
  }
}
