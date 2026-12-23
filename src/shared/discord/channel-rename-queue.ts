export class ChannelRenameRateLimited extends Error {
  constructor(readonly retryAfterMs: number) {
    super(`renommage limité par Discord, réessai dans ${Math.ceil(retryAfterMs / 1000)} s`);
  }
}

export type CancelTimer = () => void;

export interface ChannelRenameQueueDeps {
  rename(channelId: string, name: string): Promise<void>;
  onError?(channelId: string, error: unknown): void;
  windowMs?: number;
  maxPerWindow?: number;
  errorBackoffMs?: number;
  now?: () => number;
  schedule?: (run: () => void, delayMs: number) => CancelTimer;
}

export interface RenameRequest {
  urgent?: boolean;
  current?: string | null;
}

interface PendingRename {
  name: string;
  urgent: boolean;
}

interface ChannelSlot {
  applied: string | null;
  pending: PendingRename | null;
  inFlight: PendingRename | null;
  recentRenames: number[];
  rateLimitedUntil: number;
  failedUntil: number;
  failing: boolean;
  timerAt: number | null;
  cancelTimer: CancelTimer | null;
  settled: Promise<void>;
}

export const DISCORD_RENAME_WINDOW_MS = 10 * 60_000;
export const DISCORD_RENAMES_PER_WINDOW = 2;
export const RENAME_ERROR_BACKOFF_MS = 60 * 60_000;
const SLOTS_KEPT_FOR_URGENT = 1;

const defaultSchedule = (run: () => void, delayMs: number): CancelTimer => {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return () => clearTimeout(timer);
};

export class ChannelRenameQueue {
  private readonly slots = new Map<string, ChannelSlot>();
  private readonly windowMs: number;
  private readonly maxPerWindow: number;
  private readonly errorBackoffMs: number;
  private readonly now: () => number;
  private readonly schedule: (run: () => void, delayMs: number) => CancelTimer;

  constructor(private readonly deps: ChannelRenameQueueDeps) {
    this.windowMs = deps.windowMs ?? DISCORD_RENAME_WINDOW_MS;
    this.maxPerWindow = deps.maxPerWindow ?? DISCORD_RENAMES_PER_WINDOW;
    this.errorBackoffMs = deps.errorBackoffMs ?? RENAME_ERROR_BACKOFF_MS;
    this.now = deps.now ?? Date.now;
    this.schedule = deps.schedule ?? defaultSchedule;
  }

  request(channelId: string, name: string, { urgent = false, current }: RenameRequest = {}): void {
    const slot = this.slot(channelId);
    if (slot.applied === null && current) slot.applied = current;
    if (name === (slot.inFlight?.name ?? slot.applied)) {
      slot.pending = null;
      this.clearTimer(slot);
      return;
    }
    slot.pending = { name, urgent: urgent || (slot.pending?.urgent ?? false) };
    this.pump(channelId, slot);
  }

  retryFailed(channelId: string): void {
    const slot = this.slots.get(channelId);
    if (!slot || !slot.failedUntil) return;
    slot.failedUntil = 0;
    this.pump(channelId, slot);
  }

  upcomingName(channelId: string): string | null {
    const slot = this.slots.get(channelId);
    return slot?.pending?.name ?? slot?.inFlight?.name ?? null;
  }

  pendingName(channelId: string): string | null {
    return this.slots.get(channelId)?.pending?.name ?? null;
  }

  settled(channelId: string): Promise<void> {
    return this.slots.get(channelId)?.settled ?? Promise.resolve();
  }

  private slot(channelId: string): ChannelSlot {
    let slot = this.slots.get(channelId);
    if (!slot) {
      slot = {
        applied: null,
        pending: null,
        inFlight: null,
        recentRenames: [],
        rateLimitedUntil: 0,
        failedUntil: 0,
        failing: false,
        timerAt: null,
        cancelTimer: null,
        settled: Promise.resolve(),
      };
      this.slots.set(channelId, slot);
    }
    return slot;
  }

  private windowFreesAt(slot: ChannelSlot, urgent: boolean, now: number): number {
    slot.recentRenames = slot.recentRenames.filter(at => at + this.windowMs > now);
    const allowed = this.maxPerWindow - (urgent ? 1 : 1 + SLOTS_KEPT_FOR_URGENT);
    const excess = slot.recentRenames.length - Math.max(allowed, 0);
    return excess > 0 ? slot.recentRenames[excess - 1] + this.windowMs : now;
  }

  private dueAt(slot: ChannelSlot, pending: PendingRename, now: number): number {
    return Math.max(slot.rateLimitedUntil, slot.failedUntil, this.windowFreesAt(slot, pending.urgent, now));
  }

  private pump(channelId: string, slot: ChannelSlot): void {
    if (slot.pending && slot.pending.name === slot.applied) slot.pending = null;
    if (slot.inFlight || !slot.pending) {
      if (!slot.pending) this.clearTimer(slot);
      return;
    }
    const now = this.now();
    const at = this.dueAt(slot, slot.pending, now);
    if (at <= now) {
      this.clearTimer(slot);
      this.flush(channelId, slot, slot.pending);
      return;
    }
    if (slot.timerAt !== null && slot.timerAt <= at) return;
    this.clearTimer(slot);
    slot.timerAt = at;
    slot.cancelTimer = this.schedule(() => {
      slot.timerAt = null;
      slot.cancelTimer = null;
      this.pump(channelId, slot);
    }, at - now);
  }

  private flush(channelId: string, slot: ChannelSlot, rename: PendingRename): void {
    slot.pending = null;
    slot.inFlight = rename;
    slot.settled = this.deps
      .rename(channelId, rename.name)
      .then(
        () => {
          slot.applied = rename.name;
          slot.recentRenames.push(this.now());
          slot.failing = false;
        },
        error => {
          if (error instanceof ChannelRenameRateLimited) {
            slot.rateLimitedUntil = this.now() + error.retryAfterMs;
            slot.pending = slot.pending ? { ...slot.pending, urgent: slot.pending.urgent || rename.urgent } : rename;
            return;
          }
          slot.failedUntil = this.now() + this.errorBackoffMs;
          slot.pending ??= rename;
          if (!slot.failing) this.deps.onError?.(channelId, error);
          slot.failing = true;
        },
      )
      .finally(() => {
        slot.inFlight = null;
        this.pump(channelId, slot);
      });
  }

  private clearTimer(slot: ChannelSlot): void {
    slot.cancelTimer?.();
    slot.cancelTimer = null;
    slot.timerAt = null;
  }
}
